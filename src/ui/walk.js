// Walk: see the venue at eye level, as someone in the audience. Drag to look around, or with the
// Walk tool to walk, as in SketchUp; the arrow keys, WASD or the buttons in the view move you over the floor too,
// stopping at walls.
import { D2R, clamp } from '../core/units.js';
import { sweep } from '../core/collide.js';
import { personLabel } from '../scene/compute.js';
import { venueHit } from '../scene/collide.js';
import { walkHit } from '../scene/doors.js';
import { V, baseAt, onBalcony, riserTopAt, screenWorld, siteDims, thG } from '../scene/geometry.js';
import { personH } from '../scene/objects.js';
import { renderer } from '../scene/three.js';
import { PT } from '../state/plan.js';
import { fmtLen } from '../state/bound.js';
import { S, camera } from '../state/live.js';
import { camMode, setCam } from './camera.js';
import { parseLen } from './dimensions.js';
import { $, el, touch, toast } from './dom.js';
import { setView } from './header.js';
import { KEYS } from './loop.js';
import { targetScreen } from './panels/projectors.js';

/* eyes sit this far below the top of the head */
const EYE = 0.11;
/* metres per second at a stroll and with Shift, degrees per second turning, metres kept from walls, and the height
   above the floor walls are felt at (over steps and kerbs) */
const PACE = 1.4,
  FAST = 4.5,
  TURN = 80,
  CLEAR = 0.3,
  WAIST = 1,
  /* how far out of the room you can walk through a doorway */
  OUT = 8,
  /* a Walk drag this many pixels long goes at a stroll, twice as long twice as fast, and so on; the first few do nothing */
  STRIDE = 120,
  SLACK = 5,
  /* SketchUp's eye height for a spot picked on the floor (5' 6"), and the least and most you can set */
  SPOT_EYE = 1.6764,
  EYES = [0.3, 30];
const HEIGHTS = [
  ['Standing', 'standing'],
  ['Seated', 'chair'],
  ['Wheelchair', 'wheel'],
  ['Child', 'child'],
].map(([t, k]) => [t, PT[k].h - EYE]);
const MAC = /Mac/.test(navigator.platform);
/* the analysis views, which walking swaps for the picture itself */
const ANALYSIS = ['lum', 'edges', 'overlap', 'source'];
/* where you are: { x, z, lvl, z0 (least z), yaw, pitch (radians), eye, y (eased eye level) }, or null */
let me = null,
  look = null,
  /* what the left button does: look around or walk */
  tool = 'look',
  /* the Show mode to go back to on leaving */
  wasView = null,
  bar;

/* runs in start-up order (called from main.js) */
export function initWalk() {
  bar = $('#walkBar');
  const hs = $('#walkEye');
  HEIGHTS.forEach(([t, h]) => {
    const b = el('button', '', t);
    b.type = 'button';
    b._h = h;
    b.addEventListener('click', () => {
      me.eye = h;
      showEye();
    });
    hs.append(b);
  });
  $('#walkEyeIn').addEventListener('change', (e) => {
    const v = parseLen(e.target.value);
    if (v) me.eye = clamp(v, ...EYES);
    else toast(`Type a height, like 5' 6" or 1.6 m`);
    showEye();
  });
  $('#walkTool')
    .querySelectorAll('button')
    .forEach((b) => b.addEventListener('click', () => setWalkTool(b.dataset.w)));
  setWalkTool('look');
  /* held like a key; a keyboard press on the button takes one short step */
  bar.querySelectorAll('[data-k]').forEach((b) => {
    const k = b.dataset.k,
      up = () => KEYS.delete(k);
    b.addEventListener('pointerdown', (e) => {
      b.setPointerCapture(e.pointerId);
      KEYS.add(k);
      /* a quick tap can end before the next frame: move at once */
      walkStep(0.15);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => b.addEventListener(n, up));
    b.addEventListener('click', (e) => {
      if (e.detail) return;
      KEYS.add(k);
      walkStep(0.3);
      up();
    });
  });
  $('#walkEnd').addEventListener('click', () => setCam('orbit'));
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', (e) => {
    if (camMode !== 'person' || look) return;
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    cv.setPointerCapture(e.pointerId);
    /* the middle button looks around whichever tool is on */
    if (tool !== 'walk' || e.button) return;
    const r = cv.getBoundingClientRect(),
      mark = el('div', 'walkmark');
    mark.style.left = e.clientX - r.left + 'px';
    mark.style.top = e.clientY - r.top + 'px';
    cv.parentElement.append(mark);
    look.walk = { mark, dx: 0, dy: 0 };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!look || e.pointerId !== look.id || !me) return;
    if (look.walk) {
      Object.assign(look.walk, {
        dx: e.clientX - look.x,
        dy: e.clientY - look.y,
        shift: e.shiftKey,
        /* run and no walls: Ctrl and Alt on Windows, Option and Command on a Mac */
        run: MAC ? e.altKey : e.ctrlKey,
        ghost: MAC ? e.metaKey : e.altKey,
      });
      return;
    }
    /* a mouse turns your head the way it moves, as in SketchUp; a finger has hold of the scene */
    const k = ((camera.fov * D2R) / cv.clientHeight) * (e.pointerType === 'touch' ? 1 : -1);
    me.yaw += (e.clientX - look.x) * k;
    me.pitch = clamp(me.pitch + (e.clientY - look.y) * k, -1.4, 1.4);
    look.x = e.clientX;
    look.y = e.clientY;
  });
  ['pointerup', 'pointercancel'].forEach((n) => cv.addEventListener(n, stopLook));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && camMode === 'person' && !e.defaultPrevented && $('#modal').hidden) setCam('orbit');
  });
}
function stopLook() {
  if (look && look.walk) look.walk.mark.remove();
  look = null;
}
function setWalkTool(t) {
  tool = t;
  $('#walkTool')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.w === t ? 'true' : 'false'));
}
function showEye() {
  $('#walkEyeIn').value = fmtLen(me.eye);
  $('#walkEye')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', Math.abs(b._h - me.eye) < 0.005 ? 'true' : 'false'));
}
const floorAt = (x, z, lvl) => Math.max(baseAt(x, z, lvl), onBalcony(x, z, lvl) ? -Infinity : riserTopAt(x, z));
/* as far from a toward (x, z) as the walls allow */
function stroll(a, x, z) {
  const y = floorAt(a.x, a.z, a.lvl) + WAIST,
    hit = walkHit(CLEAR) || venueHit(CLEAR);
  return hit ? sweep({ x: a.x, y, z: a.z }, { x, y, z }, hit) : { x, z };
}
/* the screen to look at: the selected one, the selected projector's, else the first */
function watched() {
  const by = (id) => S.screens.find((s) => s.id === id),
    p = S.sel && S.projectors.find((x) => x.id === S.sel.id);
  return (S.sel && by(S.sel.id)) || (p && targetScreen(p)) || S.screens[0];
}
/* a good spot to start from: the house of a theatre, else out in front of the screen */
function startSpot(s) {
  if (S.mode === 'theatre') {
    const g = thG();
    return { x: g.cx, z: g.zA + g.t.houseL * 0.4, lvl: 'floor' };
  }
  const { W, L } = siteDims();
  const { p, n } = s ? screenWorld(s, 0.5, 0.5) : {};
  if (!s || Math.hypot(n.x, n.z) < 0.2) return { x: W / 2, z: L * 0.7, lvl: 'floor' };
  const k = 1 / Math.hypot(n.x, n.z),
    a = { x: p.x + n.x * k * 0.5, z: p.z + n.z * k * 0.5, lvl: 'floor' },
    d = Math.max(2, s.w * 1.2);
  return { ...a, ...stroll(a, a.x + n.x * k * d, a.z + n.z * k * d) };
}
/* called by setCam as the camera enters Walk: from person h, a spot picked with Stand here ({ spot, x, z, lvl, look (a
   point) or ahead (a direction) }), the selected person, or in front of the screen */
export function enterWalk(h) {
  h = h || (S.sel && S.people.find((x) => x.id === S.sel.id));
  const s = watched();
  const at = h ? { x: h.x, z: h.z, lvl: h.lvl } : startSpot(s);
  me = {
    x: at.x,
    z: at.z,
    lvl: at.lvl,
    yaw: 0,
    pitch: 0,
    eye: !h ? HEIGHTS[0][1] : h.spot ? SPOT_EYE : personH(h) - EYE,
  };
  /* in a theatre's house you stay in the house, off the stage */
  me.z0 = S.mode === 'theatre' && me.z >= thG().zA ? thG().zA + CLEAR : 0;
  me.y = floorAt(me.x, me.z, me.lvl) + me.eye;
  const d =
    h && h.spot
      ? h.look
        ? h.look.clone().sub(V(me.x, me.y, me.z))
        : V(h.ahead.x, 0, h.ahead.z)
      : s
        ? screenWorld(s, 0.5, 0.5).p.sub(V(me.x, me.y, me.z))
        : V(0, 0, -1);
  me.yaw = Math.atan2(-d.x, -d.z);
  me.pitch = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -1.4, 1.4);
  bar.hidden = false;
  $('#beamBtn').disabled = true;
  showEye();
  if (ANALYSIS.includes(S.view)) {
    wasView = S.view;
    setView('content');
  }
  $('#hint').textContent = touch()
    ? 'Drag to look around · hold an arrow to walk or turn'
    : `Eye level${!h ? ' in the audience' : h.spot ? '' : ' from ' + personLabel(h, S.people.indexOf(h))} · drag to look around, or choose Walk to drag your way through · arrow keys or WASD to walk, Shift for faster · Esc to leave`;
}
export function leaveWalk() {
  if (!me) return;
  stopLook();
  me = null;
  bar.hidden = true;
  $('#beamBtn').disabled = false;
  if (wasView && S.view === 'content') setView(wasView);
  wasView = null;
}
/* the speed a Walk drag of v pixels gives, in strolls */
const pull = (v) => (Math.sign(v) * Math.max(0, Math.abs(v) - SLACK)) / STRIDE;
/* each frame: keys and buttons held, and a Walk drag */
export function walkStep(dt) {
  if (!me) return;
  const on = (...ks) => (ks.some((k) => KEYS.has(k)) ? 1 : 0);
  me.yaw += (on('arrowleft') - on('arrowright')) * TURN * D2R * dt;
  let fw = on('w', 'arrowup') - on('s', 'arrowdown'),
    rt = on('d') - on('a'),
    ghost = false;
  const n = Math.hypot(fw, rt) || 1,
    p = (KEYS.has('shift') ? FAST : PACE) / n;
  fw *= p;
  rt *= p;
  const w = look && look.walk;
  if (w) {
    const v = w.run ? FAST : PACE,
      up = -pull(w.dy) * v,
      side = pull(w.dx);
    if (w.shift) {
      rt += side * v;
      if (up) {
        me.eye = clamp(me.eye + up * dt, ...EYES);
        showEye();
      }
    } else {
      fw += up;
      me.yaw -= side * TURN * 0.5 * D2R * dt;
    }
    ghost = w.ghost;
  }
  if (!fw && !rt) return;
  const c = Math.cos(me.yaw),
    s = Math.sin(me.yaw),
    { W, L } = siteDims(),
    x = me.x + (rt * c - fw * s) * dt,
    z = me.z + (-rt * s - fw * c) * dt;
  /* outdoors there are no walls: stay on the site */
  const out = walkHit(CLEAR) ? OUT : 0;
  const tx = clamp(x, Math.min(-out, me.x), Math.max(W + out, me.x)),
    tz = clamp(z, Math.min(me.z0 - out, me.z), Math.max(L + out, me.z)),
    r = ghost ? { x: tx, z: tz } : stroll(me, tx, tz);
  me.x = r.x;
  me.z = r.z;
}
/* put the camera at your eyes; steps and slopes are eased so the view doesn't jolt */
export function placeWalk() {
  if (!me) return;
  const y = floorAt(me.x, me.z, me.lvl) + me.eye;
  me.y = Math.abs(y - me.y) < 0.002 ? y : me.y + (y - me.y) * 0.25;
  camera.position.set(me.x, me.y, me.z);
  camera.up.set(0, 1, 0);
  camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  if (camera.fov !== 62) {
    camera.fov = 62;
    camera.updateProjectionMatrix();
  }
}
