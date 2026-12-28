import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanValue, readPlan, sharedPlan } from '../../src/core/share.js';

test('text from outside cannot carry markup, script links or prototype keys', () => {
  const o = cleanValue(
    JSON.parse(
      '{"name":"<img src=x onerror=\\"a\\">","src":" javascript:alert(1)","n":[1,true,null],"__proto__":{"x":1}}',
    ),
  );
  assert.ok(!/[<>"]/.test(o.name));
  assert.equal(o.src, '');
  assert.deepEqual(o.n, [1, true, null]);
  assert.equal(o.x, undefined);
});
test('a plan is read, anything else is refused', () => {
  assert.equal(readPlan('nope'), null);
  assert.equal(readPlan('{"projectors":[]}'), null);
  assert.equal(readPlan('{"projectors":[],"screens":[],"name":"Åsa’s room"}').name, 'Åsa’s room');
});
test('option pictures survive only when they are images', () => {
  const t = (thumb) =>
    readPlan(JSON.stringify({ projectors: [], screens: [], options: [{ name: 'A', thumb }] })).options[0].thumb;
  assert.equal(t('data:image/jpeg;base64,AAAA'), 'data:image/jpeg;base64,AAAA');
  assert.equal(t('data:image/jpeg;base64,AA" onerror="x'), '');
});
test('a link leaves out costs, artwork, notes and options, and keeps only the equipment in use', () => {
  const s = sharedPlan({
    name: 'Show',
    projectors: [{ id: 'p', model: 'u-1', lens: 'x', cost: 900, img: { key: 'k' } }],
    screens: [{ id: 's', cost: 5 }],
    options: [{}],
    proposal: { notes: 'private' },
    lib: { projectors: [{ id: 'u-1' }, { id: 'u-2' }], lenses: [{ id: 'l' }] },
  });
  assert.deepEqual(s, {
    name: 'Show',
    projectors: [{ id: 'p', model: 'u-1', lens: 'x' }],
    screens: [{ id: 's' }],
    lib: { projectors: [{ id: 'u-1' }], lenses: [] },
  });
});
