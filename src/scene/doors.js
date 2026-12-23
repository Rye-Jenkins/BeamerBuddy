// The live room's doors and openings (S.room.openings, absent until the first is made; indoor rooms only): where they
// sit, and what the plan's own objects do to them. The maths is core/openings.js.
import { footprint } from '../core/furniture.js';
import { D2R } from '../core/units.js';
import {
  clearWidth,
  doorwayHit,
  holesOverlap,
  inTheWay,
  isDoorway,
  placeOpening,
  reattach,
  wallsOf,
} from '../core/openings.js';
import { S } from '../state/live.js';
import { fmtLen } from '../state/bound.js';
import { PT } from '../state/plan.js';
import {
  arcOf,
  groundY,
  personBase,
  riserMatrix,
  roomPts,
  screenMatrix,
  screenWorld,
  segsOf,
  V,
  floorBase,
} from './geometry.js';
import { personLabel } from './compute.js';
import { personH } from './objects.js';

export function roomWalls() {
  return S.mode === 'indoor' ? wallsOf(roomPts(), S.room.W, S.room.L) : [];
}
/* every opening with its wall and the hole it makes; p is null when it isn't on a wall or no longer fits there */
export function openingsNow(walls = roomWalls()) {
  if (S.mode !== 'indoor') return [];
  return (S.room.openings || []).map((o) => {
    const wall = walls.find((w) => w.key === o.wall) || null;
    return { o, wall, p: wall && placeOpening(o, wall.len, S.room.H) };
  });
}
/* run change(), which reshapes the room, keeping each opening on its wall where one is still there. dx, dz: how far
   the plan moved with it. Returns a note for the user when any lost their wall, or '' */
export function keepOpenings(change, dx = 0, dz = 0) {
  const from = roomWalls();
  change();
  const n = reattach(S.room.openings || [], from, roomWalls(), dx, dz);
  return n
    ? `${n === 1 ? 'A door or opening no longer has a wall' : `${n} doors or openings no longer have a wall`}: choose one in Venue → Doors & openings.`
    : '';
}
/* the wall test for walking, once a doorway you could walk through is there; null keeps the usual one */
export function walkHit(clr) {
  const walls = roomWalls(),
    ways = openingsNow(walls).filter(({ o, p }) => p && isDoorway(o) && (o.kind !== 'door' || o.open));
  if (!ways.length) return null;
  return doorwayHit(
    walls.map((w) => ({ ...w, gaps: ways.filter((x) => x.wall === w).map(({ p }) => [p.x0, p.x1]) })),
    clr,
    0.1,
  );
}
const xz = (v) => [v.x, v.z];
/* a box's floor outline from its matrix and size */
const rectOf = (M, w, d) =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => xz(V((a * w) / 2, 0, (b * d) / 2).applyMatrix4(M)));
/* everything that could stand in a doorway, as core/openings.js inTheWay() reads it */
function things() {
  const out = [];
  for (const r of S.risers || []) {
    const y0 = groundY(r.x, r.z);
    out.push({ name: r.name, y0, y1: y0 + r.h, shapes: [rectOf(riserMatrix(r), r.w, r.d)] });
  }
  for (const s of S.screens) {
    const M = screenMatrix(s),
      K = segsOf(arcOf(s)),
      P = (k, v) => screenWorld(s, k / K, v, M).p;
    const shapes = [],
      ys = [];
    for (let k = 0; k <= K; k++) ys.push(P(k, 0).y, P(k, 1).y);
    for (let k = 0; k < K; k++)
      /* a tilted screen covers floor; an upright one is a line */
      shapes.push(
        Math.abs(s.tilt) < 0.5
          ? [xz(P(k, 0)), xz(P(k + 1, 0))]
          : [xz(P(k, 0)), xz(P(k + 1, 0)), xz(P(k + 1, 1)), xz(P(k, 1))],
      );
    out.push({ name: s.name, y0: Math.min(...ys), y1: Math.max(...ys), shapes });
  }
  S.people.forEach((h, i) => {
    const r = (PT[h.type] || PT.standing).r,
      y0 = personBase(h);
    const ring = Array.from({ length: 12 }, (_, k) => [
      h.x + r * Math.cos(k * 30 * D2R),
      h.z + r * Math.sin(k * 30 * D2R),
    ]);
    out.push({ name: personLabel(h, i), y0, y1: y0 + personH(h), shapes: [ring] });
  });
  for (const f of S.furniture || []) {
    const y0 = floorBase(f);
    out.push({ name: f.name, y0, y1: y0 + f.h, shapes: [footprint(f)] });
  }
  return out;
}
const list = (a) => new Intl.ListFormat('en').format(a.length > 4 ? [...a.slice(0, 3), `${a.length - 3} more`] : a);
/* problems with the doors and openings, in plain words: [{ lvl, t, id }] */
export function openingWarnings() {
  const all = openingsNow(),
    out = [];
  if (!all.length) return out;
  const obst = things();
  all.forEach(({ o, wall, p }, i) => {
    const warn = (t) => out.push({ lvl: 'warn', t, id: o.id });
    if (!wall) {
      warn(`${o.name} isn’t on a wall, so it isn’t shown. Choose a wall for it in Venue → Doors & openings.`);
      return;
    }
    if (!p) {
      warn(
        `${o.name} no longer fits, so it isn’t shown: ${wall.label} is ${fmtLen(wall.len)} long and ${fmtLen(S.room.H)} high. Make it smaller or move it to another wall.`,
      );
      return;
    }
    all.slice(i + 1).forEach((q) => {
      if (q.p && q.wall === wall && holesOverlap(p, q.p)) warn(`${o.name} and ${q.o.name} overlap.`);
    });
    const { way, swing } = inTheWay(o, p, wall, obst);
    if (way.length) warn(`${o.name} is blocked: ${list(way)} ${way.length > 1 ? 'are' : 'is'} in the doorway.`);
    if (swing.length)
      warn(`${o.name} can’t open fully: ${list(swing)} ${swing.length > 1 ? 'are' : 'is'} where the door swings.`);
  });
  return out;
}
/* one line about an opening, for lists and reports */
export function openingText({ o, wall, p }) {
  const size = `${fmtLen(o.w)} × ${fmtLen(o.h)}`;
  if (!p) return `${size} · ${wall ? 'doesn’t fit ' + wall.label : 'not on a wall'}`;
  return `${wall.label} · ${size}${o.sill > 0 ? `, ${fmtLen(o.sill)} above the floor` : ''}${isDoorway(o) ? ` · about ${fmtLen(clearWidth(o))} clear` : ''}${o.kind === 'door' ? (o.open ? ' · open' : ' · closed') : ''}`;
}
