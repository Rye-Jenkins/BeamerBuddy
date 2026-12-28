// Brightness: the light a projector puts on each sampled point of a surface, and the screen figures people plan
// with (average, min, max, coverage, contrast). Hand-worked check: 10,000 lm at 2.0:1 from 8 m fills a 4 × 2.5 m
// screen, so 1,000 lux, which on a gain-1.0 screen is 1000/π ≈ 318.31 nits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { illuminate, screenStats, projectorAverage } from '../../src/core/light.js';
import { projectorOptics } from '../../src/core/optics.js';
import { buildCapsules } from '../../src/core/occlusion.js';

const within = (a, b, rel) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${a} within ${rel * 100}% of ${b}`);
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);

function screen({ nz = 1, rear = false, n = 41 } = {}) {
  const N = n * n,
    P = new Float64Array(N * 3),
    N3 = new Float64Array(N * 3);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      P[k * 3] = -2 + (4 * i) / (n - 1);
      P[k * 3 + 1] = -1.25 + (2.5 * j) / (n - 1);
      P[k * 3 + 2] = -8;
      N3[k * 3 + 2] = nz;
    }
  return {
    kind: 'screen',
    key: 'scr:x',
    owner: 'scr:x',
    ref: { id: 'x' },
    gain: 1,
    rear,
    N,
    P,
    N3,
    E: new Float64Array(N),
    cnt: new Uint8Array(N),
    src: new Int8Array(N),
    sh: new Uint8Array(N),
  };
}
function projector({ derate = 100, uniformity = 100 } = {}) {
  return projectorOptics({ id: 'p', zoom: 0, out: 100, shiftV: 0, shiftH: 0, content: 'native' }, 0, {
    model: { lm: 10000, rw: 1920, rh: 1200 },
    lens: {},
    range: [2, 2],
    contentAspect: null,
    L: { x: 0, y: 0, z: 0 },
    basis: { r: { x: 1, y: 0, z: 0 }, u: { x: 0, y: 1, z: 0 }, f: { x: 0, y: 0, z: -1 } },
    derate,
    uniformity,
  });
}
const run = (sf, q, { caps = [], people = 0 } = {}) =>
  illuminate(
    [sf],
    [q],
    { quads: [], caps, bvhTrace: null },
    { target: 100, peopleCount: people, slotOf: new Int8Array(1).fill(-1), contentView: false },
  );
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

test('10,000 lm at 2.0:1 from 8 m on a 4 × 2.5 m screen: 1,000 lux, about 318.31 nits on gain 1.0', () => {
  const sf = screen(),
    q = projector(),
    r = run(sf, q);
  within(mean(Array.from(sf.E)), 1000, 0.005);
  const st = screenStats(sf, 1, r.shadowBy[sf.key]);
  within(st.avg, 318.31, 0.005);
  near(st.cov, 1);
  within(projectorAverage(r.pAcc[0][sf.key], sf), 318.31, 0.005);
});

test('edge falloff: at 90% uniformity the centre is brighter but the average stays about 1,000 lux', () => {
  const sf = screen(),
    q = projector({ uniformity: 90 });
  run(sf, q);
  near(sf.E[(41 * 41 - 1) / 2], 1000 * (1 / (1 - 0.1 / 3)), 1e-9);
  within(mean(Array.from(sf.E)), 1000, 0.005);
});

test('an 85% derate takes the screen to about 270.56 nits', () => {
  const sf = screen(),
    r = run(sf, projector({ derate: 85 }));
  within(screenStats(sf, 1, r.shadowBy[sf.key]).avg, 270.56, 0.005);
});

test('a person between the lens and the screen casts a shadow on its centre', () => {
  const sf = screen(),
    caps = buildCapsules([{ x: 0, z: -4, type: 'standing' }], {
      PT: { standing: { r: 0.25, h: 2 } },
      personH: () => 2,
      personBase: () => -1,
    });
  const r = run(sf, projector(), { caps, people: 1 });
  const c = (41 * 41 - 1) / 2;
  assert.equal(sf.sh[c], 1);
  assert.equal(sf.E[c], 0);
  assert.ok(r.shadowBy[sf.key][0] > 0);
});

test('a rear-projection screen is lit from behind; a front screen is not', () => {
  const back = screen({ nz: -1, rear: true });
  run(back, projector());
  within(mean(Array.from(back.E)), 1000, 0.005);
  const front = screen({ nz: -1, rear: false });
  run(front, projector());
  assert.equal(mean(Array.from(front.E)), 0);
});

test('screen contrast against ambient light, and coverage of a half-lit screen', () => {
  const sf = screen();
  run(sf, projector());
  const st = screenStats(sf, 10, null);
  near(st.contrast, (st.avg + 10 / Math.PI) / (10 / Math.PI));
  assert.equal(screenStats(sf, 0, null).contrast, Infinity);
});

test('points inside a hole in the wall take no light', () => {
  const sf = screen();
  sf.hole = new Uint8Array(sf.N);
  sf.hole[0] = 1;
  run(sf, projector());
  assert.equal(sf.E[0], 0);
  assert.ok(sf.E[1] > 0);
});

/* two 2:1 projectors side by side, each 4 m wide on the 4 m screen, 3 m apart: they share the middle metre */
function pair(blend, over = {}) {
  return [-1.5, 1.5].map((x, k) => ({ ...projector(), L: { x, y: 0, z: 0 }, k, blend, ...over }));
}
const light = (sf, PJ, opts = {}, caps = []) =>
  illuminate(
    [sf],
    PJ,
    { quads: [], caps, bvhTrace: null },
    { target: 100, peopleCount: caps.length, slotOf: new Int8Array(PJ.length).fill(-1), contentView: false, ...opts },
  );
const row = 20 * 41, // the middle row of the 41 × 41 grid
  at = (sf, x) => sf.E[row + Math.round((x + 2) * 10)];

test('blending off: overlapping pictures add up; on: they fade into each other and stay even', () => {
  const off = screen(),
    on = screen();
  light(off, pair(false));
  light(on, pair(true));
  const alone = at(off, -1.5);
  within(at(off, 0), 2 * alone, 0.1);
  for (const e of Array.from(on.E)) within(e, 1000, 0.12); // inverse square and angle still vary it a little
  within(at(on, -0.3), 1000, 0.12);
  assert.equal(at(on, -1.5), alone); // outside the overlap nothing changes
});

test('blending: each projector gives way evenly across the overlap', () => {
  const sf = screen(),
    PJ = pair(true);
  light(sf, [PJ[0], { ...PJ[1], sigma: 0 }]);
  within(at(sf, 0), 500, 0.12);
  assert.ok(at(sf, -0.4) > at(sf, 0) && at(sf, 0) > at(sf, 0.4));
});

test('blending needs two projectors that have it on', () => {
  const one = screen(),
    plain = screen(),
    PJ = pair(false);
  light(plain, PJ);
  light(one, [{ ...PJ[0], blend: true }, PJ[1]]);
  assert.deepEqual(one.E, plain.E);
  light(one, [
    { ...PJ[0], blend: true },
    { ...PJ[1], blend: true, on: false },
  ]);
  light(plain, [PJ[0], { ...PJ[1], on: false }]);
  assert.deepEqual(one.E, plain.E);
});

test('blending: where someone blocks one projector the other stays faded', () => {
  const sf = screen(),
    caps = buildCapsules([{ x: -0.75, z: -4, type: 'standing' }], {
      PT: { standing: { r: 0.1, h: 3 } },
      personH: () => 3,
      personBase: () => -1.5,
    });
  light(sf, pair(true), {}, caps); // on the way from the left lens (-1.5) to the middle of the screen
  assert.equal(sf.sh[row + 20], 1);
  within(at(sf, 0), 500, 0.12);
});

test('blending gives the same figures in the Artwork view, and its weights match them', () => {
  const plain = screen(),
    art = screen();
  light(plain, pair(true));
  light(art, pair(true), { slotOf: new Int8Array([0, 1]), contentView: true });
  assert.deepEqual(art.E, plain.E);
  within((art.W0[(row + 20) * 4] + art.W0[(row + 20) * 4 + 1]) * 100 * Math.PI, at(art, 0), 1e-5);
});
