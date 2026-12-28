// Start here: plain questions in, one projector and lens out, with the reasons and a few alternatives.
import { lensRangeFor } from '../core/catalog/library.js';
import { MODELS, orientOf } from '../core/catalog/projectors.js';
import { restShift } from '../core/catalog/shift.js';
import { hungLevelScale, lumensNeeded, pickWithAlternatives, reaches } from '../core/suggest.js';
import { D2R, FT, pct } from '../core/units.js';
import { IMGS, IMG_ACCEPT, addArtwork, badArtwork } from '../scene/content.js';
import { compute, stats } from '../scene/compute.js';
import { V, aspectVal, baseAt, chordHOf, chordOf, screenWorld, siteDims, thG } from '../scene/geometry.js';
import { buildObjects } from '../scene/objects.js';
import { buildSurfaces } from '../scene/surfaces.js';
import { defaultLens, fmtL, fmtLen, fromD, lensRange, lensesFor, modelOf } from '../state/bound.js';
import { freshState, newProjector, newScreen, thDefaults } from '../state/plan.js';
import { markWizardSeen, save } from '../state/storage.js';
import { LIB, S, setS } from '../state/live.js';
import { setCam } from './camera.js';
import { $, el, esc, openModal, toast } from './dom.js';
import { setView, syncHeader } from './header.js';
import { applyAutoMount, isPortrait, mountOK, mountOf } from './mounting.js';
import { btn, changed, fld, num, render, sel, setTab } from './panel.js';
import { fitProj, modelOptions, modelSearch, needFor } from './panels/projectors.js';
import { projWarnings } from './panels/report.js';
import { keepMine } from './plans.js';
import { pctS, setRO } from './readouts.js';
export let wzChoices;
/* runs where this section ran before, in start-up order (called from main.js) */
export function initWizard() {
  /* the pick plus up to three alternatives from other makers or another brightness tier */
  wzChoices = pickWithAlternatives;
}
/* ============================== START HERE: setup wizard ============================== */
/* plain questions in, one projector + lens out, with the reasons and a few alternatives. Single projector for now */
export const WZ_ROOMS = {
  small: { t: 'Small room', d: 'a project space or small gallery', W: 6, L: 8, H: 3 },
  medium: { t: 'Medium room', d: 'a typical gallery', W: 9, L: 12, H: 4 },
  large: { t: 'Large room', d: 'a hall or big white cube', W: 15, L: 20, H: 6 },
};
export const WZ_LIGHT = {
  blackout: { t: 'Blackout', d: 'like a cinema: no light except the projection', amb: 0.1, target: 60 },
  dim: { t: 'Dim gallery', d: 'like a museum room with a few spotlights on other works', amb: 1, target: 120 },
  some: { t: 'Some light', d: 'like a lobby or a room with daylight kept out but lights on', amb: 20, target: 300 },
  bright: {
    t: 'Bright',
    d: 'normal room lighting or daylight; projection will look washed out',
    amb: 400,
    target: 600,
  },
};
export const WZ_ASPECT = { '16:9': 1.78, '4:3': 1.33, '1:1': 1, '2.39:1': 2.39, '32:9': 32 / 9, '9:16': 0.5625 };
/* whole feet, or metres, for a round description of a room */
const len0 = (m) => (S.units === 'ft' ? `${Math.round(m * FT)} ft` : `${m} m`);
/* the shape of the picture: one of the usual ones, or the artwork's own */
const shapeOf = (a) => (a.aspect === 'art' && a.art ? a.art.w / a.art.h : WZ_ASPECT[a.aspect] || 1.78);
const EVERYDAY_LM = 6000; // home, office and classroom projectors: a built-in lens and up to this many lumens
const OVERLAP = 0.15; // how much of each picture two side-by-side projectors share
/* the answers a plan remembers, so Start here opens where it was left */
const ANSWERS = ['space', 'room', 'W', 'L', 'H', 'surface', 'fill', 'width', 'aspect', 'art', 'light', 'place'];
ANSWERS.push('count', 'kind', 'own');
export let WZ = null;
export function wzDefaults() {
  return {
    step: 0,
    space: 'gallery',
    room: 'medium',
    W: 9,
    L: 12,
    H: 4,
    surface: 'wall',
    fill: true,
    width: 4,
    aspect: '16:9',
    light: 'dim',
    place: 'back',
    art: null,
    count: 1,
    kind: 'everyday',
    own: {
      model: 'custom',
      lens: 'custom',
      cName: 'My projector',
      cLm: 3500,
      cMin: 1.3,
      cMax: 1.6,
      cRw: 1920,
      cRh: 1080,
    },
  };
}
/* the scene the answers describe, without a projector yet */
export function wzScene(a) {
  const ns = freshState();
  ns.units = S ? S.units : 'ft';
  ns.lib = LIB;
  ns.wizard = JSON.parse(JSON.stringify(Object.fromEntries(ANSWERS.map((k) => [k, a[k]]))));
  ns.name = 'My mockup';
  setS(ns);
  const L = WZ_LIGHT[a.light];
  S.ambient = L.amb;
  S.target = L.target;
  if (a.space === 'theatre') {
    S.mode = 'theatre';
    S.th = thDefaults();
  } else if (a.space === 'outdoor') {
    S.mode = 'outdoor';
  } else {
    S.mode = 'indoor';
    /* the wizard's sizes are a plain rectangle: a drawn room would override them */
    S.room = { ...S.room, W: a.W, L: a.L, H: a.H, shape: null };
  }
  const { W, L: Ln } = siteDims(),
    asp = shapeOf(a),
    g = S.mode === 'theatre' ? thG() : null;
  const Hroom = S.mode === 'indoor' ? S.room.H : S.mode === 'theatre' ? S.th.flyH : 12;
  /* how wide the image can be: "fill" uses most of the wall (or floor) without running into the ceiling */
  /* a floor image seen from overhead can only be as wide as a short lens reaches from the ceiling (about 0.7 × the height) */
  let w = a.fill
    ? a.surface === 'floor'
      ? Math.min(W * 0.6, Ln * 0.5 * asp, (Hroom - 0.35) / 0.7)
      : S.mode === 'theatre'
        ? S.th.stageW * 0.8
        : W * 0.85
    : fromD(+a.width || 1);
  const elev = a.surface === 'floor' ? 0.01 : S.mode === 'theatre' ? 0.3 : a.surface === 'screen' ? 0.6 : 0.5;
  if (a.surface !== 'floor') {
    const room = Hroom - elev - 0.3;
    if (w / asp > room) w = room * asp;
  }
  w = Math.max(0.3, +w.toFixed(2));
  const h = +(w / asp).toFixed(2);
  const cx = g ? g.cx : W / 2;
  let sc;
  if (a.surface === 'floor') {
    const zc = S.mode === 'theatre' ? g.zP * 0.5 : Math.min(Ln * 0.45, Ln - h / 2 - 0.5);
    sc = newScreen({
      name: 'Floor image',
      w,
      h,
      aspect: 'custom',
      x: cx,
      z: +(zc + h / 2).toFixed(3),
      elev: 0.01,
      tilt: -90,
      gain: 0.6,
    });
  } else {
    const z = a.surface === 'screen' ? (S.mode === 'theatre' ? g.zP - 1.2 : 1.5) : S.mode === 'theatre' ? 0.4 : 0.04;
    sc = newScreen({
      name: a.surface === 'screen' ? 'Screen' : 'Wall image',
      w,
      h,
      aspect: 'custom',
      x: cx,
      z,
      elev,
      gain: a.surface === 'screen' ? 1 : 0.85,
    });
  }
  S.screens.push(sc);
  return sc;
}
/* where the projector starts for each answer; 'close' is placed later from the lens (Place level for target) */
export function wzSpot(a, sc) {
  const { W, L } = siteDims(),
    c = screenWorld(sc, 0.5, 0.5).p,
    g = S.mode === 'theatre' ? thG() : null;
  const H = S.mode === 'indoor' ? S.room.H : S.mode === 'theatre' ? S.th.houseH : 6,
    w = chordOf(sc);
  if (a.place === 'down') return { x: c.x, z: c.z, h: H - 0.35, lvl: 'floor' };
  if (a.place === 'ceiling') {
    const z = S.mode === 'theatre' ? g.zA + S.th.houseL * 0.3 : Math.min(c.z + Math.max(2.5, w * 1.3), L - 0.6);
    let h = H - 0.35;
    if (g) {
      /* low enough to see the top of the image under the proscenium */
      const top = screenWorld(sc, 0.5, 1).p,
        open = S.th.stageH + S.th.proH - 0.15;
      h = Math.min(h, top.y + ((open - top.y) * (z - top.z)) / (g.zP - top.z) - baseAt(c.x, z, 'floor'));
    }
    return { x: c.x, z, h: Math.max(2.5, h), lvl: 'floor' };
  }
  if (S.mode === 'theatre')
    return S.th.bal
      ? { x: g.cx, z: g.L - 0.7, h: Math.min(2.6, S.th.houseH - S.th.balH - 0.5), lvl: 'balcony' }
      : { x: g.cx, z: g.L - 0.7, h: 3, lvl: 'floor' };
  if (S.mode === 'outdoor') return { x: c.x, z: Math.min(L - 1, c.z + Math.max(10, w * 2)), h: 3, lvl: 'floor' };
  return { x: c.x, z: L - 0.6, h: Math.min(2.5, H - 0.3), lvl: 'floor' };
}
/* spec-sheet lumens a body needs to average the target on this surface, after the derate and a picture that may not fill the chip */
export function wzLumens(sc, target, m, content) {
  return lumensNeeded(target, chordOf(sc), chordHOf(sc), sc.gain, S.derate, m, aspectVal(content));
}
/* every catalog body + lens that can do the job from this spot, best first; one entry per body (its best lens) */
export function pickProjector(sc, spot, a) {
  const out = [],
    probe = { ...newProjector(), ...spot, content: contentOf(sc), lens: '' };
  const close = a.place === 'close',
    down = a.place === 'down',
    c = screenWorld(sc, 0.5, 0.5).p;
  const L0 = V(spot.x, baseAt(spot.x, spot.z, spot.lvl) + spot.h, spot.z),
    dist = L0.distanceTo(c),
    above = a.place === 'ceiling' || down;
  for (const m of MODELS) {
    if (m.custom || m.dis) continue;
    const o = orientOf(m);
    if (above && !mountOK(o, 'ceiling')) continue; /* would have to hang upside down */
    if (down && !(o && o.free)) continue; /* pointing straight down needs a body rated for any tilt */
    if (o && !o.free && o.tilt != null && !down) {
      const pitch = Math.abs(Math.atan2(c.y - L0.y, Math.hypot(c.x - L0.x, c.z - L0.z)) / D2R);
      if (pitch > o.tilt) continue;
    }
    const need = needFor(m, probe, sc, dist),
      req = wzLumens(sc, S.target, m, probe.content);
    let best = null;
    for (const l of lensesFor(m)) {
      if (l.custom || l.user) continue;
      const r = lensRangeFor(l, m, probe),
        lm = m.lm * (l.lm || 1);
      if (lm < req) continue;
      if (close) {
        if (r[0] > 0.9 || belowFloor(m, l, sc)) continue;
      } else if (!reaches(r, need)) continue;
      const k = lm / req,
        mid = r[1] > r[0] ? Math.abs((close ? r[0] : need) - (r[0] + r[1]) / 2) / ((r[1] - r[0]) / 2) : 0;
      const sc0 = Math.abs(Math.log(k / 1.3)) + 0.25 * mid + (close ? r[0] : 0) + (m.unc ? 0.3 : 0) + (l.est ? 0.2 : 0);
      if (!best || sc0 < best.score) best = { m, l, r, need, req, lm, score: sc0 };
    }
    if (best) out.push(best);
  }
  return out.sort((x, y) => x.score - y.score);
}
const contentOf = (sc) => String(+(chordOf(sc) / chordHOf(sc)).toFixed(4));
/* the part of the image each projector fills: all of it, or two halves that overlap in the middle */
export function wzParts(a, sc) {
  if (a.count !== 2) return [{ sc }];
  const w = sc.w / (2 - OVERLAP),
    off = (sc.w - w) / 2,
    share = w / sc.w;
  return [
    { sc: { ...sc, w, x: sc.x - off }, part: [0, share] },
    { sc: { ...sc, w, x: sc.x + off }, part: [1 - share, share] },
  ];
}
/* standing level and upright, this lens would have to sit under the floor for its picture to land on sc */
const belowFloor = (m, l, sc) => {
  const c = screenWorld(sc, 0.5, 0.5).p;
  return c.y - baseAt(c.x, c.z, 'floor') - (restShift(m, l) / 100) * chordHOf(sc) < 0.05;
};
/* where a given body can stand to fill sc: the lens and the distance nearest the spot asked for, or how small the
   image has to be when even the far wall is too close. The spot moves along the room, toward or away from the image */
function standFor(m, sc, spot, a) {
  const probe = { ...newProjector(), ...spot, content: contentOf(sc), ...(m.custom ? a.own : {}) },
    c = screenWorld(sc, 0.5, 0.5).p,
    rise = baseAt(spot.x, spot.z, spot.lvl) + spot.h - c.y,
    dist = Math.hypot(rise, spot.z - c.z),
    k = dist / needFor(m, probe, sc, dist),
    /* pointing straight down it can't move back; otherwise it can use the length of the room */
    far = a.place === 'down' ? dist : Math.max(dist, Math.hypot(rise, siteDims().L - 0.6 - c.z)),
    /* hung from a high ceiling, stand back enough not to look steeply down */
    want = a.place === 'close' ? 0 : a.place === 'ceiling' ? Math.max(dist, Math.abs(rise) * 2.2) : dist;
  let best = null;
  for (const l of lensesFor(m)) {
    if ((l.user && !m.user) || (l.custom && !m.custom)) continue;
    const range = lensRangeFor(l, m, probe),
      near = range[0] * k * 1.01,
      long = Math.max(near, range[1] * k * 0.99),
      d = Math.min(Math.max(want, near), long),
      size = Math.min(1, far / near),
      at = Math.min(d, far);
    const gap = (1 - size) * 1000 + Math.abs(at - want);
    if (!best || gap < best.gap) best = { l, size, at, gap };
  }
  if (!best) return null;
  const flat = Math.sqrt(Math.max(0, best.at ** 2 - rise ** 2));
  /* how far it tips to aim: the lens above (or below) the image, plus or minus what a fixed offset adds */
  const off = Math.atan(((restShift(m, best.l) / 100) * chordHOf(sc)) / best.at),
    tip = Math.abs(Math.atan2(rise, flat) + (a.place === 'ceiling' ? -off : off)) / D2R;
  return {
    m,
    ...best,
    tip: a.place === 'close' || a.place === 'down' ? 0 : tip,
    slant: Math.atan2(Math.abs(rise), flat),
    spot:
      a.place === 'down'
        ? { ...spot, h: +(spot.h - (dist - best.at)).toFixed(3) }
        : { ...spot, z: +(c.z + flat).toFixed(3) },
  };
}
/* everyday projectors that light sc brightly enough from somewhere in the room, best first */
function everyday(sc, spot, a) {
  const above = a.place === 'ceiling' || a.place === 'down';
  return MODELS.filter((m) => m.fx && !m.dis && m.lm <= EVERYDAY_LM)
    .filter((m) => {
      const o = orientOf(m);
      return !above || (mountOK(o, 'ceiling') && (a.place !== 'down' || (o && o.free)));
    })
    .map((m) => ({ ...standFor(m, sc, spot, a), lm: m.lm, req: wzLumens(sc, S.target, m, contentOf(sc)) }))
    .filter((c) => c.l && c.size >= 1 && c.lm * (a.place === 'down' ? 1 : Math.cos(c.slant)) >= c.req * 1.12)
    .filter((c) => {
      const o = orientOf(c.m);
      if (a.place === 'close' && belowFloor(c.m, c.l, sc)) return false;
      return !o || o.free || o.tilt == null || c.tip <= o.tilt;
    })
    .map((c) => ({ ...c, score: Math.log(c.lm / c.req) + c.gap * 0.15 + c.tip / 25 + (c.m.unc ? 0.3 : 0) }))
    .sort((x, y) => x.score - y.score);
}
/* make the image k times its size, keeping its middle across the wall and its bottom edge */
function resize(sc, k) {
  sc.w = +(sc.w * k).toFixed(3);
  sc.h = +(sc.h * k).toFixed(3);
}
/* put the chosen body (or a pair of them) in the scene, mount it, aim and zoom */
export function wzBuild(a, sc, spot, ch) {
  S.projectors = [];
  wzParts(a, sc).forEach(({ sc: part, part: cut }) => {
    const p = newProjector({
      model: ch.m.id,
      lens: ch.l.id,
      ...(ch.spot || spot),
      x: part.x,
      target: sc.id,
      autoMount: true,
      roll: 0,
      content: contentOf(part),
      blend: !!cut,
      ...(ch.m.custom ? a.own : {}),
    });
    if (a.art) p.img = { ...a.art, ...(cut ? { part: cut } : {}) };
    p.shiftV = restShift(ch.m, ch.l);
    p.shiftH = 0;
    S.projectors.push(p);
    /* on a shelf or stand it sits upright; on the ceiling Auto hangs it the right way */
    if (a.place === 'back' || a.place === 'close') p.autoMount = false;
    else applyAutoMount(p, true);
    /* placed level, a hair larger than the image, so its edges are covered */
    if (a.place === 'close' || ch.level)
      fitProj(p, 'place', { ...part, w: part.w * 1.02, h: part.h * 1.02, elev: part.elev - part.h * 0.01 });
    else fitProj(p, 'fill', part);
  });
  S.sel = { kind: 'proj', id: S.projectors[0].id };
}
/* draw the result and, where a slight tilt leaves a sliver of the edge dark, open the zoom until the image is covered.
   One standing level right by the wall is already placed to fill it */
function wzSettle(a, sc) {
  changed('surf');
  buildSurfaces();
  buildObjects();
  compute();
  if (a.place === 'close' || (WZ.pick && WZ.pick.level)) return;
  const parts = wzParts(a, sc);
  for (let i = 0; i < 10 && stats.scr[sc.id] && stats.scr[sc.id].cov < 0.985; i++) {
    let moved = false;
    S.projectors.forEach((p, n) => {
      const [lo, hi] = lensRange(p);
      if (hi <= lo || p.zoom <= 0) return;
      p.zoom = Math.max(0, p.zoom - (0.01 * (lo + p.zoom * (hi - lo))) / (hi - lo));
      fitProj(p, 'aim', parts[n].sc);
      moved = true;
    });
    if (!moved) break;
    compute();
  }
}
/* the image as asked for, or a little smaller at a time until find() has projectors for it. When they aren't good (they
   can't stand near the spot asked for), a size up to a third smaller is tried for ones that can. Leaves sc at that size */
function biggest(a, sc, find) {
  const { w, h } = sc,
    at = (k) => {
      sc.w = +(w * k).toFixed(3);
      sc.h = +(h * k).toFixed(3);
    };
  let first = 0,
    found = null;
  for (let k = 1; k > 0.1 && k > first * 0.67; k *= 0.95) {
    at(k);
    const { list, good } = find(wzParts(a, sc)[0].sc, wzSpot(a, sc));
    if (!list.length || (first && !good)) continue;
    first = first || k;
    found = { k, list };
    if (good) break;
  }
  at(found ? found.k : 1);
  return found ? wzChoices(found.list) : [];
}
export function wzRun(a) {
  const sc = wzScene(a);
  let spot = wzSpot(a, sc),
    ch = [];
  WZ.asked = chordOf(sc);
  if (a.kind === 'own') {
    const m = modelOf({ ...newProjector(), ...a.own });
    let one = standFor(m, wzParts(a, sc)[0].sc, spot, a);
    const again = (k) => {
      resize(sc, k);
      spot = wzSpot(a, sc);
      one = standFor(m, wzParts(a, sc)[0].sc, spot, a);
    };
    if (one && one.size < 1) again(one.size * 0.99);
    /* a fixed offset that would mean a steep tilt: stand it level instead, as short-throw projectors are installed,
       with the image small enough that the lens stays above the floor */
    if (one && a.place === 'back' && one.tip > 12 && one.at < chordOf(sc)) {
      const over = restShift(m, one.l) / 100 - 0.5,
        fits = over > 0 ? (sc.elev - 0.06) / over / sc.h : 1;
      if (fits < 1 && fits > 0.5) again(fits);
      if (one && !belowFloor(m, one.l, sc)) one.level = true;
    }
    /* the same on the ceiling: hung level and upside down at the height its offset needs, tilting being no use to a
       short-throw lens that throws its picture well below itself. The image shrinks if that is above the ceiling.
       An offset under 25% would leave it hanging in front of the image, so those still tilt */
    if (one && a.place === 'ceiling' && a.surface !== 'floor' && mountOK(orientOf(m), 'ceiling')) {
      const base = restShift(m, one.l);
      if (base >= 25 && one.at < chordOf(wzParts(a, sc)[0].sc)) {
        const bottom = screenWorld(sc, 0.5, 0).p.y,
          top = baseAt(spot.x, spot.z, spot.lvl) + spot.h,
          /* the offset is a share of the chip's full height, which a picture wider than the chip doesn't fill */
          full = Math.max(1, (contentOf(wzParts(a, sc)[0].sc) * m.rh) / m.rw),
          fits = hungLevelScale(bottom, sc.h * 1.02, base * full, top);
        if (fits < 1 && fits > 0.5) again(fits);
        if (one && fits > 0.5) Object.assign(one, { level: true, low: fits < 0.97 });
      }
    }
    if (one)
      ch = [{ ...one, lm: m.lm, req: wzLumens(wzParts(a, sc)[0].sc, S.target, m, contentOf(wzParts(a, sc)[0].sc)) }];
  } else {
    const near = (c) => c.gap < 1 || c.gap < c.at * 0.35;
    if (a.kind === 'everyday')
      ch = biggest(a, sc, (part, sp) => {
        const all = everyday(part, sp, a),
          close = all.filter(near);
        return { list: close.length ? close : all, good: close.length > 0 };
      });
    WZ.rental = a.kind === 'everyday' && !ch.length;
    if (!ch.length)
      ch = biggest(a, sc, (part, sp) => {
        const list = pickProjector(part, sp, a);
        return { list, good: true };
      });
    spot = wzSpot(a, sc);
  }
  WZ.sc = sc;
  WZ.spot = spot;
  WZ.choices = ch;
  WZ.pick = ch[0] || null;
  if (WZ.pick) wzBuild(a, sc, spot, WZ.pick);
  else S.projectors = [];
  wzSettle(a, sc);
  syncHeader();
}
export function wzWhy(a) {
  const ch = WZ.pick,
    sc = WZ.sc,
    L = WZ_LIGHT[a.light];
  const img = `${fmtLen(chordOf(sc))} × ${fmtLen(chordHOf(sc))}`;
  if (!ch) {
    const req = wzLumens(sc, S.target, { rw: 16, rh: 9 }, '1.78'),
      maxLm = Math.max(...MODELS.filter((m) => !m.custom).map((m) => m.lm));
    const tips = [
      req > maxLm
        ? `Even the brightest projector in the catalog (${maxLm.toLocaleString()} lm) can’t light ${img} to ${L.t.toLowerCase()} levels: make the image smaller or the room darker.`
        : '',
      'Try another spot for the projector (closer, or overhead), a smaller image, or a darker room.',
    ];
    return `<p><b>Nothing in the catalog fits these answers.</b></p><p class="note">Your image is ${img} in ${L.t.toLowerCase()} light, so it needs roughly ${(Math.round(req / 1000) * 1000).toLocaleString()} lumens.</p>${tips
      .filter(Boolean)
      .map((t) => `<p class="note">${esc(t)}</p>`)
      .join('')}`;
  }
  const p = S.projectors[0],
    st = stats.proj[p.id],
    q = st && st.q,
    mk = mountOf(p),
    dist = st && st.dist,
    scr = stats.scr[sc.id],
    two = a.count === 2;
  const flags = [];
  if (WZ.asked && chordOf(sc) < WZ.asked * 0.97)
    flags.push(
      ch.low
        ? `You asked for ${fmtLen(WZ.asked)} wide. This projector has to hang well above its image, and the ceiling is too low for that size, so we made it ${fmtLen(chordOf(sc))}.`
        : a.kind === 'own'
          ? `You asked for ${fmtLen(WZ.asked)} wide. About the biggest this projector can make cleanly in this room is ${fmtLen(chordOf(sc))}, so we made it that.`
          : a.kind === 'any' || WZ.rental
            ? `You asked for ${fmtLen(WZ.asked)} wide. We made it ${fmtLen(chordOf(sc))}, about the biggest ${two ? 'two of the projectors' : 'one projector'} in our list can light well here.`
            : `You asked for ${fmtLen(WZ.asked)} wide. We made it ${fmtLen(chordOf(sc))}, about the biggest an everyday projector can light well here. For the full size, choose “Any, including rental” in step 4${!two && shapeOf(a) >= 2.2 ? ', or use two projectors' : ''}.`,
    );
  if (WZ.rental)
    flags.push('No everyday projector suits this space, so this is a larger model you would usually rent.');
  if (ch.level && a.place === 'ceiling')
    flags.push(
      `Hang ${two ? 'both' : 'it'} level and square to the wall, not tilted, with the lens ${fmtLen(p.h)} above the floor and ${fmtLen(Math.abs(p.z - sc.z))} out from the image. The lens throws the picture down from there, so the height matters.`,
    );
  else if (ch.spot && a.place !== 'close' && a.place !== 'down' && ch.gap > 1)
    flags.push(
      ch.level
        ? 'Its lens needs it near the wall, standing level and square to it, in front of visitors. Keep people from walking between it and the image.'
        : a.place === 'back'
          ? `Its lens needs it closer than the back of the ${a.space === 'outdoor' ? 'site, so it needs a stand' : 'room, so it needs a stand, a shelf or a ceiling mount'} there, clear of heads.`
          : 'Its lens sets how far from the image it has to hang.',
    );
  if (two && shapeOf(a) < 2.2)
    flags.push(
      'Two side by side work best on images more than twice as wide as they are tall. On this shape much of their light is unused.',
    );
  if (two)
    flags.push(
      'The two pictures overlap in the middle and fade into each other, so the join doesn’t show. That needs edge blending, which most everyday projectors don’t have: plan on a media player or computer that does it.',
    );
  if (scr && scr.cov < 0.9)
    flags.push(`It lights only ${pct(scr.cov)} of the image from there. Try another place for it, or a smaller image.`);
  if (p.h < 0) flags.push('Standing level, its lens would be under the floor. Hang it, or lift the image higher.');
  if (mk === 'ceiling') flags.push('It hangs upside down (ceiling mount); the app flips the picture for you.');
  if (isPortrait(mk)) flags.push('It runs on its side (portrait).');
  if ((Math.abs(p.shiftV) > 0.5 || Math.abs(p.shiftH) > 0.5) && !(ch.m.off != null && !ch.m.sv))
    flags.push(`It uses lens shift (${pctS(p.shiftV)} up/down) to line the picture up without tilting.`);
  if (st && st.keystone > 12)
    flags.push(`It meets the surface at ${st.keystone.toFixed(0)}°, so expect some keystone correction.`);
  if (a.light === 'bright') flags.push('The room is bright: blacks will look grey. Darken the room if you can.');
  if (shapeOf(a) < 1 && !two)
    flags.push(
      'A tall image uses the middle of a landscape projector’s frame. A projector turned on its side would be brighter, if the model allows it.',
    );
  S.projectors.forEach((x) =>
    projWarnings(x)
      .filter((w) => w.lvl === 'bad')
      .forEach((w) => flags.push(w.t)),
  );
  const name = ch.m.custom ? a.own.cName || 'Your projector' : `${ch.m.mfr} ${ch.m.name}`,
    lens = ch.m.fx || ch.m.custom ? '' : ` with the <b>${esc(ch.l.name.split(' (')[0])}</b> lens`,
    got = scr && scr.avg ? scr.avg : 0,
    k = got / S.target;
  const bright = !got
    ? ''
    : k >= 0.97
      ? `The image should reach about <b>${fmtL(got, sc.gain)}</b>. We aimed for ${fmtL(S.target, sc.gain)}, so it is <span class="ok">bright enough</span>.`
      : `The image should reach about <b>${fmtL(got, sc.gain)}</b>, and this light needs about ${fmtL(S.target, sc.gain)}, so it will look <span class="${k > 0.75 ? 'warn' : 'bad'}">${k > 0.75 ? 'a little dim' : 'dim'}</span>. An image about ${fmtLen(chordOf(sc) * Math.sqrt(k))} wide would be bright enough, or make the room darker.`;
  return `<p>${two ? 'Two of the' : a.kind === 'own' ? '' : 'We chose the'} <b>${esc(name)}</b> (${(+ch.m.lm).toLocaleString()} lumens${two ? ' each' : ''})${lens}${a.kind === 'own' ? ` can fill an image` : ' for an image'} <b>${img}</b>.</p>
    <p>${bright}</p>
    <p>${two ? 'Each' : 'It'} ${mk === 'ceiling' ? 'hangs' : 'stands'} <b>${dist ? fmtLen(dist) : '—'}</b> from the middle of the image, with the lens ${fmtLen(p.h)} up${q ? ` (throw ratio ${q.tr.toFixed(2)}:1)` : ''}.</p>
    ${flags.length ? `<ul class="wzflags">${flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    <p class="note">These are planning estimates. Confirm the lens and distance with the maker’s calculator before you buy or rent.</p>`;
}
export function wzCard(title, desc, on, fn, dis) {
  const b = el('button', 'wzcard');
  b.type = 'button';
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (dis) {
    b.disabled = true;
  }
  b.append(el('b', '', esc(title)), el('span', '', esc(desc)));
  b.addEventListener('click', fn);
  return b;
}
export function openWizard() {
  if (!WZ) WZ = Object.assign(wzDefaults(), S && S.wizard ? { ...S.wizard, step: 0 } : {});
  WZ.own = { ...wzDefaults().own, ...WZ.own };
  WZ.step = 0;
  WZ.kept = null;
  if (WZ.aspect === 'art' && !(WZ.art && IMGS[WZ.art.key])) Object.assign(WZ, { art: null, aspect: '16:9' });
  markWizardSeen();
  wzRender();
}
export function wzClose() {
  $('#modal').hidden = true;
  markWizardSeen();
}
/* the projector someone already has: found in the list, or typed from its manual */
function ownFields(a) {
  const o = a.own,
    w = el('div', 'grid2'),
    list = sel(o, 'model', modelOptions(), {
      id: 'wz-own',
      on: 'none',
      after: () => {
        o.lens = defaultLens(modelOf({ ...newProjector(), ...o }));
        wzRender();
      },
    });
  w.append(
    fld('Find it in the list', modelSearch(list, 'wz-find'), { wide: true }),
    fld('Your projector', list, { wide: true }),
  );
  if (o.model === 'custom')
    w.append(
      fld('Lumens', num(o, 'cLm', { id: 'wz-lm', kind: 'n', step: 100, min: 50, max: 100000, on: 'none' })),
      fld(
        'Throw ratio, smallest',
        num(o, 'cMin', { id: 'wz-min', kind: 'n', step: 0.01, min: 0.1, max: 30, on: 'none' }),
      ),
      fld(
        'Throw ratio, largest',
        num(o, 'cMax', { id: 'wz-max', kind: 'n', step: 0.01, min: 0.1, max: 30, on: 'none' }),
      ),
      el(
        'p',
        'note',
        'Not in the list? Both figures are in the manual or on the maker’s page. A lens that doesn’t zoom has one throw ratio: type it twice.',
      ),
    );
  return w;
}
export function wzRender() {
  const a = WZ;
  const steps = ['Space', 'Surface', 'Light', 'Projector', 'Result'];
  openModal(['Start here', `step ${a.step + 1} of ${steps.length}: ${steps[a.step]}`], (b) => {
    b.classList.add('wzbox');
    const ind = el('div', 'wzsteps');
    ind.setAttribute('role', 'list');
    steps.forEach((t, i) => {
      const s = el('span', i === a.step ? 'on' : i < a.step ? 'done' : '', `${i + 1}. ${t}`);
      s.setAttribute('role', 'listitem');
      if (i === a.step) s.setAttribute('aria-current', 'step');
      ind.append(s);
    });
    b.append(ind);
    const body = el('div', 'wzbody');
    b.append(body);
    const grid = () => {
      const g = el('div', 'wzgrid'),
        q = body.querySelectorAll('.wzq');
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', q[q.length - 1].textContent);
      body.append(g);
      return g;
    };
    const set = (k, v) => {
      a[k] = v;
      wzRender();
    };
    if (a.step === 0) {
      body.append(el('p', 'wzq', 'Where will the artwork be shown?'));
      const g = grid();
      [
        ['gallery', 'Gallery or room', 'A room with walls: gallery, studio, project space'],
        ['theatre', 'Theatre', 'A stage with a proscenium and seating'],
        ['outdoor', 'Outdoors', 'A field, courtyard or building front'],
        ['model', 'I have a SketchUp model', 'Import your own venue from SketchUp'],
      ].forEach(([v, t, d]) =>
        g.append(
          wzCard(t, d, a.space === v, () => {
            if (v === 'outdoor' && a.place === 'ceiling') a.place = 'back';
            set('space', v);
          }),
        ),
      );
      if (a.space === 'gallery') {
        body.append(el('p', 'wzq', 'How big is the room?'));
        const g2 = grid();
        Object.entries(WZ_ROOMS).forEach(([k, r]) =>
          g2.append(
            wzCard(r.t, `about ${len0(r.W)} × ${len0(r.L)}, ${len0(r.H)} high: ${r.d}`, a.room === k, () => {
              a.room = k;
              a.W = r.W;
              a.L = r.L;
              a.H = r.H;
              wzRender();
            }),
          ),
        );
        g2.append(
          wzCard('Exact size', 'type the width, length and height', a.room === 'exact', () => set('room', 'exact')),
        );
        if (a.room === 'exact') {
          const r = el('div', 'grid3');
          r.append(
            fld('Width', num(a, 'W', { min: 2, max: 200, on: 'none', id: 'wz-W' })),
            fld('Length', num(a, 'L', { min: 2, max: 200, on: 'none', id: 'wz-L' })),
            fld('Height', num(a, 'H', { min: 2, max: 60, on: 'none', id: 'wz-H' })),
          );
          body.append(r);
        }
      }
      if (a.space === 'model')
        body.append(
          el(
            'p',
            'note',
            'Import your model in Venue → Imported model, then come back here, or set up the projector yourself on the Projectors tab.',
          ),
        );
    } else if (a.step === 1) {
      body.append(el('p', 'wzq', 'What are you projecting onto?'));
      const g = grid();
      [
        ['wall', 'A wall', 'straight onto a painted wall'],
        ['screen', 'A screen', 'a free-standing screen or panel'],
        ['floor', 'The floor', 'a picture on the floor, seen from above'],
      ].forEach(([v, t, d]) =>
        g.append(
          wzCard(t, d, a.surface === v, () => {
            a.surface = v;
            if (v !== 'floor' && a.place === 'down') a.place = a.space === 'outdoor' ? 'back' : 'ceiling';
            if (v === 'floor') a.place = 'down';
            wzRender();
          }),
        ),
      );
      body.append(el('p', 'wzq', 'How big should the image be?'));
      const g2 = grid();
      g2.append(
        wzCard(
          a.surface === 'floor' ? 'As big as fits' : 'Fill the wall',
          'the largest image that fits the space',
          a.fill,
          () => set('fill', true),
        ),
        wzCard('A set width', 'type how wide it should be', !a.fill, () => set('fill', false)),
      );
      if (!a.fill) {
        const r = el('div', 'grid3');
        r.append(
          fld('Image width', num(a, 'width', { kind: 'n', step: 0.5, min: 0.3, max: 200, on: 'none', id: 'wz-w' }), {
            ro: 'wzu',
          }),
        );
        body.append(r);
        setTimeout(() => setRO('wzu', S.units), 0);
      }
      body.append(el('p', 'wzq', 'What is the artwork?'));
      const g3 = grid();
      const pick = el('input');
      pick.type = 'file';
      pick.accept = IMG_ACCEPT;
      pick.addEventListener('change', async () => {
        const f = pick.files[0];
        if (!f) return;
        try {
          a.art = await addArtwork(f);
          a.aspect = 'art';
        } catch (e) {
          toast(badArtwork(f));
        }
        wzRender();
      });
      g3.append(
        wzCard(
          a.art ? 'Your artwork' : 'Choose a file',
          a.art ? `${a.art.name}. Press to choose another` : 'a picture or video, to see it in the space',
          a.aspect === 'art',
          () => pick.click(),
        ),
      );
      [
        ['16:9', 'Widescreen', '16:9, most video'],
        ['4:3', 'Standard', '4:3, older video, many photos'],
        ['1:1', 'Square', '1:1'],
        ['2.39:1', 'Cinema wide', '2.39:1'],
        ['32:9', 'Very wide', '32:9, like two widescreens side by side'],
        ['9:16', 'Portrait', '9:16, phone-shaped'],
      ].forEach(([v, t, d]) =>
        g3.append(
          wzCard(t, d, a.aspect === v, () => {
            a.art = null;
            set('aspect', v);
          }),
        ),
      );
      body.append(el('p', 'note', 'No file yet? Pick its shape. Files stay in this browser and are never uploaded.'));
    } else if (a.step === 2) {
      body.append(el('p', 'wzq', 'How much light will be in the room?'));
      const g = grid();
      Object.entries(WZ_LIGHT).forEach(([k, l]) => g.append(wzCard(l.t, l.d, a.light === k, () => set('light', k))));
      body.append(
        el(
          'p',
          'note',
          'Darker rooms need far less projector. Every bit of room light that falls on the image greys out the blacks.',
        ),
      );
    } else if (a.step === 3) {
      body.append(el('p', 'wzq', 'Where can the projector go?'));
      const g = grid();
      const opts =
        a.surface === 'floor'
          ? [
              ['down', 'Overhead, pointing down', 'hung from the ceiling above the floor image'],
              ['ceiling', 'On the ceiling, angled', 'hung from the ceiling to one side'],
            ]
          : [
              ['back', 'Behind the audience', 'at the back of the room, on a shelf or stand above heads'],
              ...(a.space === 'outdoor'
                ? []
                : [['ceiling', 'On the ceiling', 'hung upside down between the audience and the image']]),
              ['close', 'Close to the wall', 'a short-throw projector just in front of the image'],
            ];
      opts.forEach(([v, t, d]) => g.append(wzCard(t, d, a.place === v, () => set('place', v))));
      body.append(el('p', 'wzq', 'Which projector?'));
      const g2 = grid();
      [
        ['everyday', 'Suggest an everyday one', 'home, office and classroom models: easier to buy or borrow'],
        ['any', 'Any, including rental', 'the big ones too, for large or bright rooms'],
        ['own', 'I already have one', 'see what it can do in this room'],
      ].forEach(([v, t, d]) => g2.append(wzCard(t, d, a.kind === v, () => set('kind', v))));
      if (a.kind === 'own') body.append(ownFields(a));
      body.append(el('p', 'wzq', 'How many projectors?'));
      const g3 = grid();
      g3.append(
        wzCard('One', 'the simplest to set up', a.count !== 2, () => set('count', 1)),
        wzCard('Two side by side', 'for a very wide image: each shows half, blended in the middle', a.count === 2, () =>
          set('count', 2),
        ),
      );
    } else {
      const r = el('div', 'wzresult');
      r.innerHTML = wzWhy(a);
      body.append(r);
      if (WZ.choices.length > 1) {
        body.append(el('p', 'wzq', 'Other projectors that would work'));
        const g = el('div', 'sugl');
        WZ.choices.slice(1).forEach((c) => {
          const row = el('div', 'row');
          const u = btn('Use this instead', () => {
            WZ.pick = c;
            wzBuild(a, WZ.sc, WZ.spot, c);
            wzSettle(a, WZ.sc);
            wzRender();
          });
          const why =
            c.m.lm > WZ.pick.m.lm * 1.4
              ? 'brighter, more headroom'
              : c.m.lm < WZ.pick.m.lm * 0.75
                ? 'smaller and lighter, less headroom'
                : 'similar brightness';
          row.append(
            u,
            el(
              'span',
              '',
              `<b>${esc(c.m.mfr)} ${esc(c.m.name)}</b> · ${c.m.lm.toLocaleString()} lm · ${esc(c.l.name.split(' (')[0])} · ${why}`,
            ),
          );
          g.append(row);
        });
        body.append(g);
      }
    }
    const nav = el('div', 'row wznav');
    if (a.step > 0)
      nav.append(
        btn(
          'Back',
          () => {
            a.step--;
            wzRender();
          },
          'btn',
        ),
      );
    else
      nav.append(
        btn(
          'Skip',
          () => {
            wzClose();
          },
          'btn ghost',
        ),
      );
    const sp = el('span');
    sp.style.flex = '1';
    nav.append(sp);
    if (a.step < 3)
      nav.append(
        btn(
          'Next',
          () => {
            if (a.step === 0 && a.space === 'model') {
              wzClose();
              setTab('venue');
              S.mode = 'model';
              changed('surf');
              render();
              return;
            }
            a.step++;
            wzRender();
          },
          'btn pri',
        ),
      );
    else if (a.step === 3)
      nav.append(
        btn(
          'Build my mockup',
          () => {
            if (a.own.cMax < a.own.cMin) [a.own.cMin, a.own.cMax] = [a.own.cMax, a.own.cMin];
            if (WZ.kept == null) WZ.kept = keepMine();
            wzRun(a);
            a.step = 4;
            wzRender();
          },
          'btn pri',
        ),
      );
    else {
      nav.append(
        btn(
          'Start over',
          () => {
            a.step = 0;
            wzRender();
          },
          'btn',
        ),
      );
      nav.append(
        btn(
          WZ.pick ? 'Open my mockup' : 'Open the space anyway',
          () => {
            wzClose();
            setCam('orbit');
            setView('content');
            setTab(WZ.pick ? 'proj' : 'scr');
            save();
            if (WZ.kept) toast('Your earlier plan is in Save and open.');
          },
          'btn pri',
        ),
      );
    }
    b.append(nav);
  });
}
