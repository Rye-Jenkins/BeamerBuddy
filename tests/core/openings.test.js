// Doors and openings: the hole each makes, the light that passes, keeping them when the room changes, walking through,
// and what blocks a doorway.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearWidth,
  doorwayHit,
  freeSpot,
  gridLines,
  inTheWay,
  leafOf,
  onWall,
  placeOpening,
  reattach,
  wallPieces,
  wallsOf,
} from '../../src/core/openings.js';
import { blockedByQuads } from '../../src/core/occlusion.js';
import { shapeCorners } from '../../src/core/outline.js';
import { sweep } from '../../src/core/collide.js';

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ''} ${a} vs ${b}`);
const door = (over) => ({
  id: 'd1',
  kind: 'door',
  wall: 'wF',
  at: 2,
  w: 1,
  h: 2,
  sill: 0,
  hinge: 'l',
  swing: 'in',
  open: true,
  ...over,
});
const L_SHAPE = shapeCorners([
  { len: 9 },
  { len: 12, ang: 90 },
  { len: 4, ang: 90 },
  { len: 6, ang: 90 },
  { len: 5, ang: 270 },
]).pts;

test('an opening sits where it was put, is kept within the wall, and is left out when it is too big', () => {
  assert.deepEqual(placeOpening(door(), 6, 3), { x0: 2, x1: 3, y0: 0, y1: 2 });
  assert.deepEqual(placeOpening(door({ at: 9 }), 6, 3), { x0: 5, x1: 6, y0: 0, y1: 2 });
  assert.equal(placeOpening(door({ w: 7 }), 6, 3), null);
  assert.equal(placeOpening(door({ sill: 1.5 }), 6, 3), null);
});

test('the wall left around a door and a window is the whole wall less their area', () => {
  const holes = [
    { x0: 1, x1: 2, y0: 0, y1: 2 },
    { x0: 4, x1: 5, y0: 1, y1: 2 },
  ];
  const P = wallPieces(6, 3, holes),
    area = P.reduce((s, p) => s + (p.x1 - p.x0) * (p.y1 - p.y0), 0);
  near(area, 18 - 2 - 1);
  const solid = (x, y) => P.some((p) => x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1);
  assert.equal(solid(1.5, 1), false);
  assert.equal(solid(1.5, 2.5), true);
  assert.equal(solid(4.5, 0.5), true);
  assert.equal(solid(4.5, 1.5), false);
});

test('a wall’s sample grid has lines exactly on the hole’s edges, in order, ends included', () => {
  const g = gridLines(20, 6, [2.013, 2.9]);
  assert.ok(g.includes(2.013) && g.includes(2.9));
  assert.equal(g[0], 0);
  assert.equal(g[g.length - 1], 6);
  g.slice(1).forEach((v, i) => assert.ok(v - g[i] > 0.05, `lines ${g[i]} and ${v}`));
});

/* the wall pieces and leaf as light blockers, the way scene/venue.js builds them */
const quad = (o, a, b) => ({
  owner: 'x',
  ox: o[0],
  oy: o[1],
  oz: o[2],
  ax: a[0],
  ay: a[1],
  az: a[2],
  bx: b[0],
  by: b[1],
  bz: b[2],
  nx: a[1] * b[2] - a[2] * b[1],
  ny: a[2] * b[0] - a[0] * b[2],
  nz: a[0] * b[1] - a[1] * b[0],
  aa: a[0] ** 2 + a[1] ** 2 + a[2] ** 2,
  bb: b[0] ** 2 + b[1] ** 2 + b[2] ** 2,
});
function blockers(o, w, H) {
  const p = placeOpening(o, w.len, H);
  const Q = wallPieces(w.len, H, [p]).map((r) => {
    const [a, b] = [onWall(w, r.x0), onWall(w, r.x1)];
    return quad([a[0], r.y0, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, r.y1 - r.y0, 0]);
  });
  if (o.kind === 'door') {
    const { h, c, s } = leafOf(o, p, w),
      d = o.open ? s : c;
    Q.push(quad([h[0], p.y0, h[1]], [d[0] * o.w, 0, d[1] * o.w], [0, o.h, 0]));
  }
  return Q;
}
for (const [name, walls, key] of [
  ['rectangular', wallsOf(null, 6, 8), 'wF'],
  ['drawn', wallsOf(L_SHAPE), 'w5'],
])
  test(`light from behind the wall of a ${name} room passes the open doorway only`, () => {
    const w = walls.find((q) => q.key === key),
      o = door({ wall: key });
    /* 1 m behind the wall, 1.2 m up, opposite the point s along it; to 1 m in front */
    const blocked = (o2, s, y = 1.2) => {
      const [x, z] = onWall(w, s, -1),
        [tx, tz] = onWall(w, s, 1);
      return blockedByQuads(blockers(o2, w, 3), x, y, z, tx - x, 0, tz - z, 'floor');
    };
    assert.equal(blocked(o, 2.5), false, 'through the doorway');
    assert.equal(blocked(o, 1.5), true, 'beside it');
    assert.equal(blocked(o, 2.5, 2.4), true, 'above it');
    assert.equal(blocked({ ...o, open: false }, 2.5), true, 'closed');
  });

test('hinge side and swing are as seen from inside the room, on every wall', () => {
  for (const w of [...wallsOf(null, 6, 8), ...wallsOf(L_SHAPE)]) {
    const p = placeOpening(door(), w.len, 3),
      L = leafOf(door(), p, w),
      right = [w.n[1], -w.n[0]];
    /* hinged on the left: the closed leaf runs to the right, and the open one stands into the room */
    near(L.c[0] * right[0] + L.c[1] * right[1], 1, w.key);
    near(L.s[0] * w.n[0] + L.s[1] * w.n[1], 1, w.key);
    near(leafOf(door({ swing: 'out' }), p, w).s[0], -L.s[0], w.key);
  }
});

test('turning a rectangle into drawn walls keeps each door in the same place', () => {
  const from = wallsOf(null, 6, 8),
    to = wallsOf(shapeCorners([{ len: 6 }, { len: 8, ang: 90 }, { len: 6, ang: 90 }]).pts);
  for (const w of from) {
    const o = door({ wall: w.key }),
      was = onWall(w, o.at + 0.5);
    assert.equal(reattach([o], from, to), 0);
    const now = onWall(
      to.find((q) => q.key === o.wall),
      o.at + 0.5,
    );
    near(now[0], was[0], w.key);
    near(now[1], was[1], w.key);
  }
});

test('a door whose wall is gone is kept, on no wall, and counted', () => {
  const o = door({ wall: 'wB' });
  assert.equal(reattach([o], wallsOf(null, 6, 8), wallsOf(null, 6, 5)), 1);
  assert.equal(o.wall, null);
  assert.equal(o.w, 1);
});

test('walking: through the doorway, not the wall, and not back in through the wall', () => {
  const walls = wallsOf(null, 6, 8).map((w) => ({ ...w, gaps: w.key === 'wF' ? [[2, 3]] : [] })),
    hit = doorwayHit(walls, 0.3, 0.1);
  const go = (x, z, tx, tz) => sweep({ x, y: 1, z }, { x: tx, y: 1, z: tz }, hit);
  assert.equal(go(2.5, 2, 2.5, -2).z, -2);
  assert.ok(go(1, 2, 1, -2).z > 0.29);
  assert.ok(go(1, -2, 1, 2).z < -0.29);
  assert.ok(go(3, 4, 9, 4).x < 5.71);
  /* along the wall, a step at a time, never through it */
  let p = { x: 5, z: 1 };
  for (let i = 0; i < 200; i++) p = sweep({ ...p, y: 1 }, { x: p.x - 0.01, y: 1, z: p.z - 0.05 }, hit);
  assert.ok(p.z > 0.29, `z ${p.z}`);
});

test('a bench in the doorway or the swing is reported; one clear of both, or under a hatch, is not', () => {
  const w = wallsOf(null, 6, 8)[0],
    at = (x, z, name = 'Bench 1', y1 = 0.45) => ({
      name,
      y0: 0,
      y1,
      shapes: [
        [
          [x - 0.2, z - 0.2],
          [x + 0.2, z - 0.2],
          [x + 0.2, z + 0.2],
          [x - 0.2, z + 0.2],
        ],
      ],
    });
  const chk = (o, ...t) => inTheWay(o, placeOpening(o, w.len, 3), w, t);
  assert.deepEqual(chk(door(), at(2.5, 0.5)), { way: ['Bench 1'], swing: [] });
  /* hinged at x = 2 and swinging in: 0.85 m out is past the doorway but inside the swing */
  assert.deepEqual(chk(door(), at(2.2, 0.85)), { way: [], swing: ['Bench 1'] });
  assert.deepEqual(chk(door({ swing: 'out' }), at(2.2, 0.85)), { way: [], swing: [] });
  assert.deepEqual(chk(door(), at(4, 0.5)), { way: [], swing: [] });
  assert.deepEqual(chk(door({ sill: 1, h: 1 }), at(2.5, 0.5)), { way: [], swing: [] });
  /* a screen on the wall, seen from above as a line; one hung above the door is clear */
  const scr = (y0) => ({
    name: 'Screen 1',
    y0,
    y1: y0 + 1,
    shapes: [
      [
        [1, 0.02],
        [5, 0.02],
      ],
    ],
  });
  assert.deepEqual(chk(door(), scr(0.5)).way, ['Screen 1']);
  assert.deepEqual(chk(door(), scr(2.1)).way, []);
});

test('clear width: an open leaf takes its thickness; free spots avoid other doors', () => {
  near(clearWidth(door()), 0.955);
  near(clearWidth({ ...door(), kind: 'opening' }), 1);
  assert.equal(freeSpot(6, 1, []), 2.5);
  const s = freeSpot(6, 1, [{ x0: 2, x1: 4 }]);
  assert.ok(s != null && (s + 1 <= 2 || s >= 4));
  assert.equal(freeSpot(3, 1, [{ x0: 0.5, x1: 2.5 }]), null);
});
