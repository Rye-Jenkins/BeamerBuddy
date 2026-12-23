// The plan's defaults: what an old or partial saved plan is filled in with when it loads, and what a new plan keeps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDefaults, freshState, thDefaults, modelDefaults, newFurniture } from '../../src/state/plan.js';
import { setS } from '../../src/state/live.js';

test('a plan missing the theatre, model, look and risers gets the defaults', () => {
  setS(undefined);
  const o = withDefaults({ projectors: [], people: [] });
  assert.deepEqual(o.th, thDefaults());
  assert.deepEqual(o.model, modelDefaults());
  assert.equal(o.look.style, 'solid');
  assert.deepEqual(o.risers, []);
  assert.deepEqual(o.guides, []);
  assert.deepEqual(o.measures, []);
  assert.deepEqual(o.crowds, []);
  assert.equal(o.snap, true);
  assert.equal(o.guideText, true);
  assert.equal(o.dist, 'sel');
  assert.equal(o.dimsV, 1);
});

test("the plan's own values win over the defaults", () => {
  setS(undefined);
  const o = withDefaults({
    th: { stageW: 9 },
    model: { gain: 0.3 },
    look: { style: 'ghost' },
    risers: [{ id: 'r1' }],
    snap: false,
    guideText: false,
    dist: 'all',
    dimsV: 1,
  });
  assert.equal(o.th.stageW, 9);
  assert.equal(o.th.stageD, thDefaults().stageD);
  assert.equal(o.model.gain, 0.3);
  assert.equal(o.look.style, 'ghost');
  assert.deepEqual(o.risers, [{ id: 'r1' }]);
  assert.equal(o.snap, false);
  assert.equal(o.guideText, false);
  assert.equal(o.dist, 'all');
});

test('old guide names lose their "(… from …)" suffix and duplicates are dropped', () => {
  setS(undefined);
  const g = { run: 'x', x: 0, z: 2, y: 0, name: 'Guide 2 (3 m from wall)' };
  const o = withDefaults({ guides: [g, { ...g, name: 'Guide 3' }] });
  assert.equal(o.guides.length, 1);
  assert.equal(o.guides[0].name, 'Guide 2');
  assert.equal(o.guides[0].floor, true);
});

test('a fresh plan keeps the saved options, currency, proposal and look', () => {
  const look = { col: '#CBB89D', style: 'ghost' };
  setS({
    options: [{ id: 'o1' }],
    currency: '€',
    proposal: { by: 'Studio', for: '', notes: '', compare: false },
    look,
  });
  const ns = freshState();
  assert.deepEqual(ns.options, [{ id: 'o1' }]);
  assert.equal(ns.currency, '€');
  assert.equal(ns.proposal.by, 'Studio');
  assert.equal(ns.look, look);
  assert.deepEqual(ns.projectors, []);
  setS(undefined);
});

test('a plan saved with lock-to-screen loads with the lock dropped and the projector where it was', () => {
  const o = withDefaults({ projectors: [{ id: 'p1', x: 3, z: 4, lock: { screen: 's1', tilt: 'free', pan: 'free' } }] });
  assert.equal('lock' in o.projectors[0], false);
  assert.equal(o.projectors[0].x, 3);
  assert.equal(o.projectors[0].z, 4);
});

test('a plan saved before doors loads with none; saved doors are kept and broken ones dropped', () => {
  setS(undefined);
  assert.equal('openings' in withDefaults({ room: { W: 9, L: 12, H: 4 } }).room, false);
  const d = { id: 'd1', kind: 'door', name: 'Door 1', wall: 'wB', at: 1, w: 1, h: 2, sill: 0, open: true };
  const o = withDefaults({ room: { W: 9, L: 12, H: 4, openings: [d, null, { id: 'd2', w: 'wide' }] } });
  assert.equal(o.room.openings.length, 1);
  assert.equal(o.room.openings[0].wall, 'wB');
});

test('a plan saved before furniture loads with none; saved pieces are kept and broken ones dropped', () => {
  setS(undefined);
  assert.equal('furniture' in withDefaults({}), false);
  assert.equal('furniture' in withDefaults({ furniture: [{ id: 'f9', kind: 'sofa' }] }), false);
  const f = newFurniture('bench', { x: 2 });
  assert.equal(f.name, 'Bench 1');
  assert.deepEqual(withDefaults({ furniture: [f, null] }).furniture, [f]);
});

test('plans from before model colours load with them; a look someone chose is left alone', () => {
  setS(undefined);
  const old = { style: 'solid', op: 0.45, pat: 'none', gs: 1, edges: true, shade: false };
  const plain = withDefaults({ look: { ...old, col: 'theme' } }).look;
  assert.equal(plain.shade, true);
  assert.equal(plain.light, 0.5);
  assert.deepEqual(plain.mats, {});
  assert.equal(withDefaults({ look: { ...old, col: '#5B6068' } }).look.shade, false);
  assert.equal(withDefaults({ look: { ...old, col: 'theme', style: 'lines' } }).look.shade, false);
});

test('chosen venue colours survive saving and loading; broken ones are dropped', () => {
  setS(undefined);
  const look = {
    ...withDefaults({}).look,
    col: 'own',
    walls: '#112233',
    mats: { Brick: '#aa3311' },
    light: 0.8,
    shade: false,
  };
  assert.deepEqual(withDefaults(JSON.parse(JSON.stringify({ look }))).look, look);
  const bad = withDefaults({ look: { ...look, mats: null, light: 'x' } }).look;
  assert.deepEqual(bad.mats, {});
  assert.equal(bad.light, 0.5);
});
