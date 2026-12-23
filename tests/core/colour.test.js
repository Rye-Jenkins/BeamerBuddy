// The colours the venue is drawn in: read from model materials, picked per face, and kept clear of the heatmap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NEUTRAL,
  averageColour,
  faceClass,
  hexRGB,
  impliedGain,
  materialColour,
  rgbHex,
  toned,
  twinFaces,
} from '../../src/core/colour.js';

const mat = (r, g, b, over = {}) => ({ name: 'm', color: { r, g, b }, map: null, opacity: 1, ...over });

test('hex colours go both ways; anything else is null', () => {
  assert.equal(rgbHex(hexRGB('#CBB89D')), '#cbb89d');
  for (const bad of ['theme', 'own', '#fff', undefined, {}]) assert.equal(hexRGB(bad), null);
});

test('a .dae colour is kept as written; a glTF one is turned from linear light', () => {
  assert.deepEqual(materialColour(mat(0.5, 0.25, 0), 'dae').c, [0.5, 0.25, 0]);
  const c = materialColour(mat(0.2140411, 1, 0), 'glb').c;
  assert.ok(Math.abs(c[0] - 0.5) < 1e-4 && Math.abs(c[1] - 1) < 1e-9 && c[2] === 0);
});

test('a textured material takes its picture’s average, or no colour when the picture is missing', () => {
  const m = mat(1, 1, 1, { map: {} });
  assert.equal(materialColour(m, 'dae', null).c, null);
  assert.deepEqual(materialColour(m, 'dae', [0.5, 0.4, 0.3]).c, [0.5, 0.4, 0.3]);
  assert.deepEqual(averageColour([255, 0, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0]), [0.5, 0, 0.5]);
  assert.equal(averageColour([9, 9, 9, 0]), null);
});

test('files that carry no colours, and the reader’s pink stand-in, give none', () => {
  assert.equal(materialColour(mat(1, 1, 1), 'obj').c, null);
  assert.equal(materialColour(mat(1, 1, 1), 'stl').c, null);
  assert.equal(materialColour(mat(1, 0, 1, { name: '' }), 'dae').c, null);
  assert.deepEqual(materialColour(mat(1, 0, 1), 'dae').c, [1, 0, 1]);
});

test('glass is see-through but never invisible; a fully clear material is drawn solid', () => {
  const a = (o) => materialColour(mat(1, 1, 1, o), 'dae').a;
  assert.equal(a({}), 1);
  assert.equal(a({ transparent: true, opacity: 0.3 }), 0.3);
  assert.equal(a({ transparent: true, opacity: 0.05 }), 0.15);
  assert.equal(a({ transparent: true, opacity: 0 }), 1);
  assert.ok(Math.abs(a({ transmission: 1 }) - 0.3) < 1e-9);
});

test('faces are walls, floors or ceilings, even when inside out', () => {
  assert.equal(faceClass(0, 0.5), 0);
  assert.equal(faceClass(0.3, 0.9), 0);
  for (const ny of [1, -1]) {
    assert.equal(faceClass(ny, 0), 1, 'the bottom is floor whichever way it faces');
    assert.equal(faceClass(ny, 1), 2, 'the top is ceiling whichever way it faces');
    assert.equal(faceClass(ny * 0.8, 0.2), 1, 'a raked floor');
    assert.equal(faceClass(ny * 0.8, 0.8), 2, 'a pitched roof');
  }
  assert.equal(faceClass(1, 0.5), 1, 'a balcony from above');
  assert.equal(faceClass(-1, 0.5), 2, 'a balcony from below');
  assert.deepEqual([faceClass(1), faceClass(-1), faceClass(0), faceClass(0.95)], [1, 2, 0, 1], 'a built-in room');
});

test('the two sides of a painted face are paired; a plain copy or a neighbour is not', () => {
  const a = [0, 0, 0, 1, 0, 0, 1, 1, 0],
    back = [0, 0, 0, 1, 1, 0, 1, 0, 0],
    other = [0, 0, 0, 1, 1, 0, 0, 1, 0];
  assert.deepEqual([...twinFaces(new Float32Array([...a, ...other, ...back]))], [1, 0, 1]);
  assert.deepEqual([...twinFaces(new Float32Array([...a, ...a]))], [0, 0]);
});

test('unlit surfaces are easy to see in both themes and leave room for a brighter picture', () => {
  for (const dark of [true, false]) {
    const white = toned([1, 1, 1], 0.5, dark),
      black = toned([0, 0, 0], 0.5, dark);
    assert.ok(white[0] >= 0.5 && white[0] < 0.9);
    assert.ok(black[0] > 0.05);
    assert.ok(toned(NEUTRAL, 1, dark)[0] > toned(NEUTRAL, 0, dark)[0]);
  }
  const [r, g, b] = toned([1, 0.5, 0], 0.5, true, 1);
  assert.ok(Math.abs(r - g) < 1e-9 && Math.abs(g - b) < 1e-9, 'fully faded is grey');
});

test('a gain hint only when the colour is well away from the gain set', () => {
  assert.equal(impliedGain([1, 1, 1], 0.85), null);
  assert.equal(impliedGain([0, 0, 0], 0.85), 0.05);
});
