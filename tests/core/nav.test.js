// Camera moves that match SketchUp: orbit about a point, zoom toward the pointer, recentre, and fit to view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPersp, orbitAbout, recentreBy, zoomTo } from '../../src/core/nav.js';
import { v3 } from '../../src/core/vec3.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);
const nearV = (a, b) => ['x', 'y', 'z'].forEach((k) => near(a[k], b[k]));
/* the camera's axes looking from pos to target */
function axes(pos, target) {
  const f = target.clone().sub(pos).normalize(),
    r = f
      .clone()
      .cross(v3(0, 1, 0))
      .normalize();
  return { f, r, u: r.clone().cross(f) };
}
/* where p shows on screen: sideways and up, as tangents of the view angle */
function seen(p, pos, { r, u, f }) {
  const d = p.clone().sub(pos);
  return [d.dot(r) / d.dot(f), d.dot(u) / d.dot(f)];
}

test('orbit keeps the distance to its pivot', () => {
  const t = v3(1, 2, 3),
    p = orbitAbout(v3(6, 5, 9), t, 0.7, -0.3);
  near(p.clone().sub(t).length(), Math.hypot(5, 3, 6));
});
test('a quarter turn sideways keeps the height', () =>
  nearV(orbitAbout(v3(0, 1, 5), v3(0, 1, 0), Math.PI / 2, 0), v3(5, 1, 0)));
test('orbit stops short of straight overhead instead of flipping over', () => {
  const p = orbitAbout(v3(0, 1, 5), v3(), 0, -10);
  assert.ok(p.y > 0 && p.z > 0);
});
test('zooming keeps the point under the pointer where it is on screen', () => {
  const pos = v3(8, 6, 9),
    a = axes(pos, v3(2, 1, 1)),
    p = v3(4, 0, 3),
    [x, y] = seen(p, pos, a);
  for (const k of [0.8, 1.25]) {
    const q = zoomTo(pos, p, k),
      [x2, y2] = seen(p, q, a);
    near(x2, x);
    near(y2, y);
    near(p.clone().sub(q).length(), p.clone().sub(pos).length() * k);
  }
});
test('zooming in on a surface at arm’s length goes through it, not to a stop', () => {
  assert.ok(zoomTo(v3(0, 0, 0.05), v3(), 0.8).z < 0);
});
test('recentre brings the point to the middle without getting closer', () => {
  const pos = v3(8, 6, 9),
    a = axes(pos, v3(2, 1, 1)),
    p = v3(4, 0, 3),
    m = recentreBy(pos, p, a.f);
  near(m.dot(a.f), 0);
  seen(p, pos.clone().add(m), a).forEach((v) => near(v, 0));
});
test('fit shows every point, with the widest pair touching the edges', () => {
  const pts = [0, 10].flatMap((x) => [0, 4].flatMap((y) => [0, 12].map((z) => v3(x, y, z)))),
    a = axes(v3(20, 15, 25), v3(5, 2, 6)),
    tx = 0.8,
    ty = 0.45,
    pos = fitPersp(pts, a.r, a.u, a.f, tx, ty),
    s = pts.map((p) => seen(p, pos, a));
  const w = Math.max(...s.map(([x]) => Math.abs(x) / tx)),
    h = Math.max(...s.map(([, y]) => Math.abs(y) / ty));
  assert.ok(pts.every((p) => p.clone().sub(pos).dot(a.f) > 0));
  assert.ok(w <= 1 + 1e-9 && h <= 1 + 1e-9);
  near(Math.max(w, h), 1);
});
