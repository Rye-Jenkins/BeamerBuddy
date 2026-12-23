// Doors and openings in a room's walls: where each sits, the solid wall left around it, the light and people it lets
// through, how a door leaf swings, and what stands in its way. Lengths in metres, plan points [x, z]. Clear widths and
// "in the way" checks are a planning aid, not a building-code check. Plain numbers in and out.
//
// An opening is { kind: 'door' | 'opening', wall (a wall's key), at (from the wall's start to the opening's near edge),
// w, h, sill, hinge: 'l' | 'r' (seen from inside the room), swing: 'in' | 'out', open }.
import { edges } from './outline.js';

const EPS = 1e-6;
/* a door leaf's thickness: standing open, it takes this much off the clear width */
export const LEAF = 0.045;
/* how far each side of the wall counts as standing in the doorway */
export const WAY = 0.6;

/* the room's walls as { key, label, a, b, n, len }: a and b its ends, n the unit normal into the room. pts: a drawn
   room's corners, or null for the W × L rectangle, whose walls all run away from the origin */
export function wallsOf(pts, W, L) {
  const E = pts
    ? edges(pts).map((e, i) => ({ key: 'w' + (i + 1), label: 'Wall ' + (i + 1), ...e }))
    : [
        { key: 'wF', label: 'Front wall', a: [0, 0], b: [W, 0], n: [0, 1] },
        { key: 'wB', label: 'Back wall', a: [0, L], b: [W, L], n: [0, -1] },
        { key: 'wL', label: 'Left wall', a: [0, 0], b: [0, L], n: [1, 0] },
        { key: 'wR', label: 'Right wall', a: [W, 0], b: [W, L], n: [-1, 0] },
      ];
  return E.map((e) => ({ ...e, len: Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) }));
}
const along = (w) => [(w.b[0] - w.a[0]) / w.len, (w.b[1] - w.a[1]) / w.len];
/* the plan point s along a wall and d out from it into the room */
export function onWall(w, s, d = 0) {
  const [x, z] = along(w);
  return [w.a[0] + x * s + w.n[0] * d, w.a[1] + z * s + w.n[1] * d];
}
/* the hole an opening makes in a wall len long and H high, kept within the wall's ends; null when it is too big */
export function placeOpening(o, len, H) {
  if (o.w > len + EPS || o.sill + o.h > H + EPS) return null;
  const x0 = Math.max(0, Math.min(o.at, len - o.w));
  return { x0, x1: x0 + o.w, y0: o.sill, y1: o.sill + o.h };
}
const inside = (h, x, y) => x > h.x0 + EPS && x < h.x1 - EPS && y > h.y0 + EPS && y < h.y1 - EPS;
export const inHole = (holes, x, y) => holes.some((h) => inside(h, x, y));
export const holesOverlap = (a, b) => a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.y0 < b.y1 - EPS && b.y0 < a.y1 - EPS;
/* the first free spot for an opening w wide: the middle of the wall, else the first gap from its start; null if none */
export function freeSpot(len, w, holes) {
  const free = (x) => !holes.some((h) => x < h.x1 && h.x0 < x + w);
  if (w > len) return null;
  const mid = (len - w) / 2;
  if (free(mid)) return mid;
  for (let x = 0; x <= len - w + EPS; x += 0.1) if (free(x)) return x;
  return null;
}
/* the solid wall left around the holes, as rectangles { x0, x1, y0, y1 } */
export function wallPieces(len, H, holes) {
  const xs = [...new Set([0, len, ...holes.flatMap((h) => [h.x0, h.x1])])].sort((p, q) => p - q),
    out = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const [x0, x1] = [xs[i], xs[i + 1]];
    if (x1 - x0 < EPS) continue;
    const m = (x0 + x1) / 2;
    let y = 0;
    for (const h of holes.filter((q) => q.x0 < m && q.x1 > m).sort((p, q) => p.y0 - q.y0)) {
      if (h.y0 > y + EPS) out.push({ x0, x1, y0: y, y1: h.y0 });
      y = Math.max(y, h.y1);
    }
    if (y < H - EPS) out.push({ x0, x1, y0: y, y1: H });
  }
  return out;
}
/* n evenly spaced sample lines from 0 to len, with a line exactly on each hole edge in place of any too close to it */
export function gridLines(n, len, cuts) {
  const near = (len / (n - 1)) * 0.4,
    keep = [...new Set([0, ...cuts, len])];
  const base = Array.from({ length: n }, (_, i) => (i / (n - 1)) * len);
  return [...keep, ...base.filter((v) => keep.every((k) => Math.abs(k - v) > near))].sort((p, q) => p - q);
}

/* after the room's walls change shape: put each opening on the new wall nearest to where it was (moved by dx, dz with
   the plan), or on none (wall null) when no wall running its way passes within a metre. Returns how many lost theirs */
export function reattach(openings, from, to, dx = 0, dz = 0) {
  let lost = 0;
  for (const o of openings) {
    const w = from.find((q) => q.key === o.wall);
    if (!w) continue;
    const at = Math.max(0, Math.min(o.at, w.len - o.w)),
      [x, z] = onWall(w, at + o.w / 2),
      d = along(w);
    let best = null;
    for (const t of to) {
      const e = along(t);
      if (Math.abs(d[0] * e[0] + d[1] * e[1]) < 0.9) continue;
      const s = (x + dx - t.a[0]) * e[0] + (z + dz - t.a[1]) * e[1],
        [px, pz] = onWall(t, Math.max(0, Math.min(t.len, s))),
        far = Math.hypot(px - x - dx, pz - z - dz);
      if (far <= 1 && (!best || far < best.far - EPS)) best = { far, key: t.key, at: s - o.w / 2 };
    }
    o.wall = best ? best.key : null;
    if (best) o.at = +Math.max(0, best.at).toFixed(4);
    else lost++;
  }
  return lost;
}

/* a door's hinge point h, the way its closed leaf lies (c) and the way it stands when open (s), as unit directions */
export function leafOf(o, p, w) {
  const d = along(w),
    startLeft = d[0] * w.n[1] - d[1] * w.n[0] > 0,
    atStart = (o.hinge === 'l') === startLeft,
    k = atStart ? 1 : -1,
    m = o.swing === 'out' ? -1 : 1;
  return { h: onWall(w, atStart ? p.x0 : p.x1), c: [d[0] * k, d[1] * k], s: [w.n[0] * m, w.n[1] * m] };
}
/* something you could walk through, rather than a window or hatch */
export const isDoorway = (o) => o.sill <= 0.3 && o.sill + o.h >= 1.5;
/* the width left to walk through, with a door's leaf standing open at a right angle */
export const clearWidth = (o) => (o.kind === 'door' ? Math.max(0, o.w - LEAF) : o.w);

/* do two convex plan shapes overlap (separating axis)? Two points make a line, for a screen seen from above */
export function overlap(P, Q) {
  for (const [A, B] of [
    [P, Q],
    [Q, P],
  ])
    for (let i = 0; i < A.length; i++) {
      const a = A[i],
        b = A[(i + 1) % A.length],
        nx = b[1] - a[1],
        nz = a[0] - b[0];
      const span = (R) => {
        const v = R.map((p) => p[0] * nx + p[1] * nz);
        return [Math.min(...v), Math.max(...v)];
      };
      const [a0, a1] = span(A),
        [b0, b1] = span(B),
        tol = EPS * Math.hypot(nx, nz);
      if (a1 <= b0 + tol || b1 <= a0 + tol) return false;
    }
  return true;
}
/* what stands in a doorway and in its door's swing. things = [{ name, y0, y1, shapes: [convex plan shapes] }]; each is
   named once, under the doorway if it is in both */
export function inTheWay(o, p, w, things) {
  if (!isDoorway(o)) return { way: [], swing: [] };
  const way = [onWall(w, p.x0, WAY), onWall(w, p.x1, WAY), onWall(w, p.x1, -WAY), onWall(w, p.x0, -WAY)];
  let fan = null;
  if (o.kind === 'door') {
    const { h, c, s } = leafOf(o, p, w);
    fan = [h];
    for (let i = 0; i <= 8; i++) {
      const t = (i / 8) * (Math.PI / 2),
        [k, m] = [Math.cos(t) * o.w, Math.sin(t) * o.w];
      fan.push([h[0] + c[0] * k + s[0] * m, h[1] + c[1] * k + s[1] * m]);
    }
  }
  const hits = (zone) =>
    things.filter((t) => t.y1 > p.y0 + 0.02 && t.y0 < p.y1 && t.shapes.some((q) => overlap(zone, q)));
  const a = hits(way),
    b = fan ? hits(fan).filter((t) => !a.includes(t)) : [];
  return { way: a.map((t) => t.name), swing: b.map((t) => t.name) };
}

/* a wall test for walking, as boxHit: solid walls kept clr away on both sides, with gaps to walk through. Each wall
   carries gaps [[s0, s1], ...] along it; jamb is the clearance from a gap's sides. A start already too close may move
   away or along, never closer */
export function doorwayHit(walls, clr, jamb) {
  const boxes = walls.flatMap((w) => {
    const out = [],
      d = along(w),
      solid = (s0, s1) => s1 > s0 && out.push({ c: onWall(w, (s0 + s1) / 2), d, hs: (s1 - s0) / 2 });
    let s = -clr;
    for (const [g0, g1] of [...w.gaps].sort((p, q) => p[0] - q[0])) {
      solid(s, g0 + jamb);
      s = Math.max(s, g1 - jamb);
    }
    solid(s, w.len + clr);
    return out;
  });
  return (p, q) => {
    let best = null;
    for (const { c, d, hs } of boxes) {
      const x = (p.x - c[0]) * d[0] + (p.z - c[1]) * d[1],
        y = -(p.x - c[0]) * d[1] + (p.z - c[1]) * d[0],
        dx = (q.x - p.x) * d[0] + (q.z - p.z) * d[1],
        dy = -(q.x - p.x) * d[1] + (q.z - p.z) * d[0];
      const t = enter(x, y, dx, dy, hs, clr);
      if (t != null && (best == null || t < best)) best = t;
    }
    return best;
  };
}
/* the fraction of a move at which it enters the box |x| ≤ hx, |y| ≤ hy, or null */
function enter(x, y, dx, dy, hx, hy) {
  const ex = hx - Math.abs(x),
    ey = hy - Math.abs(y);
  if (ex > 0 && ey > 0) return (ey <= ex ? y * dy : x * dx) < 0 ? 0 : null;
  let t0 = 0,
    t1 = 1;
  for (const [v, d, h] of [
    [x, dx, hx],
    [y, dy, hy],
  ]) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(v) >= h) return null;
      continue;
    }
    const a = (-h - v) / d,
      b = (h - v) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 < t1 ? t0 : null;
}
