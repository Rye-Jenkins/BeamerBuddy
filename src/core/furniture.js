// Gallery furniture: what each kind is built from, where people sit on it, and whether it blocks a ray of light.
// One table of simple shapes drives both the drawing and the shadows, so what you see is what blocks the light.
import { D2R } from './units.js';

/* w, d, h: usual size in metres. seat: how high you sit, as a fraction of the height (none: not a seat).
   parts: [shape, centre x, y, z, size x, y, z] as fractions of width, height and depth, the front toward +z.
   shape: 'box', 'cyl' (upright) or 'ball'; nothing goes below the floor */
export const FURN = {
  bench: {
    label: 'Bench',
    w: 1.5,
    d: 0.45,
    h: 0.45,
    seat: 1,
    parts: [
      ['box', 0, 0.92, 0, 1, 0.16, 1],
      ['box', -0.42, 0.42, 0, 0.05, 0.84, 0.85],
      ['box', 0.42, 0.42, 0, 0.05, 0.84, 0.85],
    ],
  },
  backed: {
    label: 'Bench with back',
    w: 1.5,
    d: 0.6,
    h: 0.85,
    seat: 0.53,
    parts: [
      ['box', 0, 0.49, 0, 1, 0.08, 1],
      ['box', 0, 0.765, -0.45, 1, 0.47, 0.1],
      ['box', -0.42, 0.225, 0, 0.05, 0.45, 0.85],
      ['box', 0.42, 0.225, 0, 0.05, 0.45, 0.85],
    ],
  },
  bean: {
    label: 'Bean bag',
    w: 0.9,
    d: 0.9,
    h: 0.7,
    seat: 0.45,
    parts: [
      ['ball', 0, 0.26, 0, 1, 0.8, 1],
      ['ball', 0, 0.62, -0.2, 0.72, 0.76, 0.55],
    ],
  },
  pouf: { label: 'Ottoman / pouf', w: 0.6, d: 0.6, h: 0.4, seat: 1, parts: [['cyl', 0, 0.5, 0, 1, 1, 1]] },
  stool: {
    label: 'Stool',
    w: 0.35,
    d: 0.35,
    h: 0.45,
    seat: 1,
    parts: [
      ['cyl', 0, 0.94, 0, 1, 0.12, 1],
      ['cyl', -0.27, 0.44, -0.27, 0.1, 0.88, 0.1],
      ['cyl', 0.27, 0.44, -0.27, 0.1, 0.88, 0.1],
      ['cyl', -0.27, 0.44, 0.27, 0.1, 0.88, 0.1],
      ['cyl', 0.27, 0.44, 0.27, 0.1, 0.88, 0.1],
    ],
  },
  lounge: {
    label: 'Lounge chair',
    w: 0.75,
    d: 0.8,
    h: 0.75,
    seat: 0.53,
    parts: [
      ['box', 0, 0.33, 0.05, 0.76, 0.4, 0.9],
      ['box', 0, 0.565, -0.4, 0.76, 0.87, 0.2],
      ['box', -0.44, 0.41, 0, 0.12, 0.56, 1],
      ['box', 0.44, 0.41, 0, 0.12, 0.56, 1],
      ['box', -0.44, 0.065, -0.42, 0.07, 0.13, 0.07],
      ['box', 0.44, 0.065, -0.42, 0.07, 0.13, 0.07],
      ['box', -0.44, 0.065, 0.42, 0.07, 0.13, 0.07],
      ['box', 0.44, 0.065, 0.42, 0.07, 0.13, 0.07],
    ],
  },
  plinth: { label: 'Plinth', w: 0.4, d: 0.4, h: 1, parts: [['box', 0, 0.5, 0, 1, 1, 1]] },
};
const kindOf = (f) => FURN[f.kind] || FURN.bench;
/* height of the seat above what it stands on; null for something nobody sits on */
export const seatOf = (f) => (kindOf(f).seat ? kindOf(f).seat * f.h : null);
/* a plan point in the piece's own axes (x along its width, z toward its front), and back */
export function toLocal(f, x, z) {
  const c = Math.cos((f.yaw || 0) * D2R),
    s = Math.sin((f.yaw || 0) * D2R),
    dx = x - f.x,
    dz = z - f.z;
  return [dx * c - dz * s, dx * s + dz * c];
}
export function toPlan(f, lx, lz) {
  const c = Math.cos((f.yaw || 0) * D2R),
    s = Math.sin((f.yaw || 0) * D2R);
  return [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
}
export function standsOn(f, x, z) {
  const [lx, lz] = toLocal(f, x, z);
  return Math.abs(lx) <= f.w / 2 && Math.abs(lz) <= f.d / 2;
}
/* the outline on the floor */
export const footprint = (f) =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => toPlan(f, (a * f.w) / 2, (b * f.d) / 2));
/* places to sit along the width, about 0.55 m each, the middle first */
export function seatSpots(f) {
  const n = Math.max(1, Math.floor(f.w / 0.55 + 1e-6));
  return Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * f.w).sort((a, b) => Math.abs(a) - Math.abs(b));
}
/* a piece as light blockers beside the people's capsules (core/occlusion.js segCap): i is its slot in the shadow
   counts, base the height it stands at */
export function furnitureCap(f, i, base) {
  const c = Math.cos((f.yaw || 0) * D2R),
    s = Math.sin((f.yaw || 0) * D2R),
    r = Math.hypot(f.w, f.d) / 2;
  return {
    i,
    parts: [],
    box: [f.x - r, base, f.z - r, f.x + r, base + f.h, f.z + r],
    solids: kindOf(f).parts.map(([shape, cx, cy, cz, sx, sy, sz]) => ({
      shape,
      c,
      s,
      x: f.x,
      y: base,
      z: f.z,
      at: [cx * f.w, cy * f.h, cz * f.d],
      size: [sx * f.w, sy * f.h, sz * f.d],
    })),
  };
}
