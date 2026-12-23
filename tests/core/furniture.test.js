// Gallery furniture: the shapes, the shadows they throw at their true height, and where people sit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FURN,
  footprint,
  furnitureCap,
  seatOf,
  seatSpots,
  standsOn,
  toLocal,
  toPlan,
} from '../../src/core/furniture.js';
import { segCap } from '../../src/core/occlusion.js';

const piece = (kind, over = {}) => {
  const { w, d, h } = FURN[kind];
  return { id: 'f1', kind, x: 5, z: 5, yaw: 0, w, d, h, ...over };
};
/* is the straight line from a to b blocked? */
const blocked = (f, a, b, base = 0) =>
  segCap(a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], furnitureCap(f, 0, base));

test('every kind is exactly as tall and wide as its size, and its seat is within it', () => {
  for (const [k, t] of Object.entries(FURN)) {
    const top = Math.max(...t.parts.map(([, , cy, , , sy]) => cy + sy / 2)),
      wide = Math.max(...t.parts.map(([, cx, , , sx]) => Math.abs(cx) + sx / 2)),
      deep = Math.max(...t.parts.map(([, , , cz, , , sz]) => Math.abs(cz) + sz / 2));
    assert.ok(Math.abs(top - 1) < 1e-9, `${k} top ${top}`);
    assert.ok(Math.abs(wide - 0.5) < 1e-9, `${k} width ${wide}`);
    assert.ok(Math.abs(deep - 0.5) < 1e-9, `${k} depth ${deep}`);
    assert.ok(!t.seat || (t.seat > 0 && t.seat <= 1), k);
  }
  assert.equal(seatOf(piece('plinth')), null);
});

test('light is blocked below the top and passes just above it, for every kind', () => {
  for (const k of Object.keys(FURN)) {
    const f = piece(k),
      /* along the width, over the tallest part */
      z = k === 'backed' ? 5 - 0.45 * f.d : k === 'lounge' ? 5 - 0.4 * f.d : k === 'bean' ? 5 - 0.2 * f.d : 5;
    const ray = (y) => blocked(f, [0, y, z], [10, y, z]);
    assert.equal(ray(f.h - 0.02), true, `${k} below its top`);
    assert.equal(ray(f.h + 0.01), false, `${k} above its top`);
  }
});

test('a bench on a riser blocks light that much higher; light passes under the seat', () => {
  const f = piece('bench');
  assert.equal(blocked(f, [5, 0.8, 0], [5, 0.8, 10]), false);
  assert.equal(blocked(f, [5, 0.8, 0], [5, 0.8, 10], 0.4), true);
  assert.equal(blocked(f, [5, 0.2, 0], [5, 0.2, 10]), false);
});

test('turning a bench turns its shadow; a wall behind the lit point does not count', () => {
  const end = [5.6, 0.42];
  assert.equal(blocked(piece('bench'), [end[0], end[1], 0], [end[0], end[1], 10]), true);
  assert.equal(blocked(piece('bench', { yaw: 90 }), [end[0], end[1], 0], [end[0], end[1], 10]), false);
  assert.equal(blocked(piece('plinth'), [5, 0.5, 0], [5, 0.5, 4]), false);
});

test('a round pouf does not block past its curve, where a box would', () => {
  const corner = 5 + 0.27;
  assert.equal(blocked(piece('pouf'), [corner, 0.2, 4.72], [corner, 0.2, 4.76]), false);
  assert.equal(blocked(piece('pouf'), [corner, 0.2, 0], [corner, 0.2, 10]), true);
  /* a slanting line across the corner of its square, outside the circle */
  assert.equal(blocked(piece('pouf'), [5.1, 0.2, 5.4], [5.4, 0.2, 5.1]), false);
  assert.equal(blocked(piece('plinth', { w: 0.6, d: 0.6 }), [5.1, 0.2, 5.4], [5.4, 0.2, 5.1]), true);
});

test('sitting: spots fit along the width, turn with the piece, and lie on it', () => {
  assert.equal(seatSpots(piece('bench')).length, 2);
  assert.equal(seatSpots(piece('bench', { w: 2.2 })).length, 4);
  assert.deepEqual(seatSpots(piece('stool')), [0]);
  const f = piece('bench', { yaw: 90 });
  for (const s of seatSpots(f)) {
    const [x, z] = toPlan(f, s, 0),
      [lx, lz] = toLocal(f, x, z);
    assert.ok(Math.abs(lx - s) < 1e-9 && Math.abs(lz) < 1e-9);
    assert.ok(standsOn(f, x, z));
  }
  assert.equal(standsOn(f, 5.6, 5), false);
  /* facing 90 degrees is toward +x, as for people */
  const [fx, fz] = toPlan(f, 0, 1);
  assert.ok(Math.abs(fx - 6) < 1e-9 && Math.abs(fz - 5) < 1e-9);
  assert.equal(footprint(f).length, 4);
});
