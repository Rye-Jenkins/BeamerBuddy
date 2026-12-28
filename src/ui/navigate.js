// Moving about the 3D view as in SketchUp: the middle button orbits (with Shift, pans), the wheel zooms at the pointer,
// and the Orbit, Pan, Zoom, Zoom window and Stand here tools do the same with the left button. OrbitControls is left
// with touch only.
import { D2R, clamp } from '../core/units.js';
import { fitPersp, orbitAbout, recentreBy, zoomTo } from '../core/nav.js';
import { castRay } from '../scene/beams.js';
import { V, onBalcony, siteDims } from '../scene/geometry.js';
import { G, controls, renderer, view, viewAspect } from '../scene/three.js';
import { S, camera, pickables, surfaces } from '../state/live.js';
import { camMode, drag, frameScene, ray, setCam, setMouse } from './camera.js';
import { $, el, say } from './dom.js';
import { guideTool, setGuideTool, siteH } from './guides.js';
import { handleDrag } from './handles.js';
import { typing } from './loop.js';
import { measTool, setMeasTool } from './measure.js';
import { crowdTool, floorPick, setCrowdTool } from './panels/crowds.js';
import { drawTool, setDrawTool } from './roomdraw.js';

const TOOLS = {
  orbit: { cursor: 'move', hint: 'Orbit: drag to turn the view · Shift-drag to pan · double-click to centre a spot' },
  pan: { cursor: 'grab', hint: 'Pan: drag to slide the view · double-click to centre a spot' },
  zoom: {
    cursor: 'ns-resize',
    hint: 'Zoom: drag up to go closer, down to back away · Shift-drag for a wider or narrower lens',
  },
  window: { cursor: 'zoom-in', hint: 'Zoom window: drag a box around what you want to fill the view' },
  place: {
    cursor: 'crosshair',
    hint: 'Stand here: click the floor to stand on that spot, or press there and drag to what you want to look at',
  },
};
const KEY = { o: 'orbit', h: 'pan', z: 'zoom' };
/* the view turns once for a drag the height of the view; one wheel notch (100) is about a fifth closer; an arrow key
   press counts as a drag this many pixels long */
const WHEEL = 0.002,
  PINCH = 0.01,
  DRAG_ZOOM = 0.006,
  NUDGE = 40,
  /* as far away (m) as zooming out goes */
  FAR = 1000;
/* where each standard view looks from: SketchUp's front is the bottom of the plan, so Front faces the front wall */
const SIDES = { iso: [1, 0.816, 1], front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0] };

/* the navigation tool in use (a key of TOOLS), or null for selecting (or the measuring or drawing tool that is on) */
export let navTool = null;
/* the drag under way: { id, kind, own (nothing else sees it), btn, x, y, sx, sy, eff, at, from, box }, or null */
let nav = null,
  wasHint = '';

/* runs in start-up order, after initCamera: its press on an object comes before this file's drag on empty space */
export function initNavigate() {
  const cv = renderer.domElement;
  cv.style.touchAction = 'none';
  controls.mouseButtons = { LEFT: null, MIDDLE: null, RIGHT: null };
  /* the canvas, and the labels and handles over it */
  const over = (e) => e.target === cv || (e.target.closest('#labels, #handles') && !typing(e));
  const moves = () => camMode === 'orbit' || camMode === 'top';
  /* capture: a navigation press is taken before any other tool sees it */
  view.addEventListener(
    'pointerdown',
    (e) => {
      if (!over(e) || drag || handleDrag) return;
      if (nav) {
        e.stopPropagation();
        return;
      }
      const chord = e.ctrlKey && e.metaKey && e.button !== 1,
        mid = e.pointerType === 'mouse' && e.button === 1,
        tool = navTool && e.button === 0;
      if (!mid && !chord && !tool) return;
      if (!moves() && !(tool && navTool === 'place')) return;
      e.stopPropagation();
      /* one finger orbits and pans through OrbitControls, so a second can still pinch */
      if (e.pointerType === 'touch' && (navTool === 'orbit' || navTool === 'pan')) return;
      controls.enabled = false;
      start(e, mid || chord ? 'orbit' : navTool, true);
    },
    true,
  );
  /* what no object or tool took: the left button orbits, the right pans */
  cv.addEventListener('pointerdown', (e) => {
    if (nav || drag || !controls.enabled || e.pointerType === 'touch') return;
    if (e.button === 0 || e.button === 2) start(e, e.button ? 'pan' : 'orbit', false);
  });
  view.addEventListener(
    'pointermove',
    (e) => {
      if (!nav || e.pointerId !== nav.id) return;
      if (nav.own) e.stopPropagation();
      /* the middle button let go while another is still down */
      if (nav.btn === 1 && !(e.buttons & 4)) {
        end();
        return;
      }
      move(e.clientX, e.clientY, e.shiftKey || (nav.btn === 1 && e.buttons & 1));
    },
    true,
  );
  view.addEventListener(
    'pointerup',
    (e) => {
      if (!nav || e.pointerId !== nav.id) return;
      if (nav.own) e.stopPropagation();
      const n = nav;
      end();
      if (n.kind === 'window') zoomWindow(n, e);
      if (n.kind === 'place') stand(n, e);
    },
    true,
  );
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('lostpointercapture', end);
  view.addEventListener(
    'mousedown',
    (e) => {
      if (!over(e)) return;
      /* no scroll-anywhere cursor on Windows */
      if (e.button === 1) e.preventDefault();
      const tool = e.button === 0 && ['orbit', 'pan', 'zoom'].includes(navTool);
      if (e.detail === 2 && moves() && (e.button === 1 || tool)) recentre(e);
    },
    true,
  );
  view.addEventListener(
    'wheel',
    (e) => {
      if (!over(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!moves() || drag || handleDrag) return;
      const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1);
      zoomAt(e, Math.exp(clamp(d, -150, 150) * (e.ctrlKey ? PINCH : WHEEL)));
    },
    { capture: true, passive: false },
  );
  window.addEventListener('keydown', onKey);
  /* capture: Escape leaves the navigation tool and nothing else, so the tool under it carries on */
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !navTool || typing(e) || busy() || $('#viewMenu').open) return;
      e.preventDefault();
      e.stopPropagation();
      end();
      setNavTool(null);
    },
    true,
  );
  document
    .querySelectorAll('[data-nav]')
    .forEach((b) => b.addEventListener('click', () => (b.dataset.nav ? setNavTool(b.dataset.nav) : selectTool())));
  $('#extBtn').addEventListener('click', zoomExtents);
  document.querySelectorAll('#sideSeg button').forEach((b) =>
    b.addEventListener('click', () => {
      standardView(b.dataset.side);
      $('#viewMenu').open = false;
      $('#viewMenu summary').focus();
    }),
  );
}
const busy = () => !$('#modal').hidden || !$('#sheet').hidden;
function onKey(e) {
  if (typing(e) || busy() || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase(),
    arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (k === 'z' && e.shiftKey) zoomExtents();
  else if (KEY[k]) setNavTool(KEY[k]);
  /* Space on a button presses it */
  else if (k === ' ' && !e.target.closest('button, summary, a, [role="button"]')) selectTool();
  else if (arrow && Object.values(KEY).includes(navTool) && (e.target === document.body || view.contains(e.target))) {
    const r = renderer.domElement.getBoundingClientRect(),
      x = r.left + r.width / 2,
      y = r.top + r.height / 2;
    nav = { kind: navTool, x, y };
    move(x + arrow[0] * NUDGE, y + arrow[1] * NUDGE, e.shiftKey);
    nav = null;
  } else return;
  e.preventDefault();
}
/* Select, as Space does in SketchUp: puts away whichever tool is on */
function selectTool() {
  setNavTool(null);
  if (measTool) setMeasTool(false);
  if (guideTool) setGuideTool(false);
  if (drawTool) setDrawTool(false);
  if (crowdTool) setCrowdTool(null);
}
/* a navigation tool sits on top of the measuring, guide or drawing tool in use, which carries on when it is put away */
export function setNavTool(t) {
  const works = { orbit: ['orbit'], place: ['orbit', 'top', 'person'] }[t] || ['orbit', 'top'];
  if (t && !works.includes(camMode)) setCam('orbit');
  const hint = $('#hint');
  if (t && !navTool) wasHint = hint.textContent;
  if (t) hint.textContent = say(TOOLS[t].hint);
  else if (navTool) hint.textContent = wasHint;
  navTool = t;
  const other = measTool || guideTool || drawTool || crowdTool;
  renderer.domElement.style.cursor = t ? TOOLS[t].cursor : other ? 'crosshair' : '';
  document
    .querySelectorAll('[data-nav]')
    .forEach((b) => b.setAttribute('aria-pressed', (b.dataset.nav || null) === t && (t || !other) ? 'true' : 'false'));
  controls.touches.ONE = camMode === 'top' || t === 'pan' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
}

/* ---------- a drag ---------- */
function start(e, kind, own) {
  nav = { id: e.pointerId, kind, own, btn: e.button, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
  renderer.domElement.setPointerCapture(e.pointerId);
  if (kind === 'window') view.append((nav.box = el('div', 'zoombox')));
  if (kind === 'place') nav.from = floorPick(e);
}
function end() {
  if (!nav) return;
  if (nav.box) nav.box.remove();
  if (nav.own) controls.enabled = camMode === 'orbit' || camMode === 'top';
  nav = null;
}
function move(x, y, shift) {
  const dx = x - nav.x,
    dy = y - nav.y,
    h = renderer.domElement.clientHeight,
    flat = camera.isOrthographicCamera;
  if (nav.kind === 'window') {
    const r = view.getBoundingClientRect();
    nav.box.style.cssText = `left:${Math.min(x, nav.sx) - r.left}px;top:${Math.min(y, nav.sy) - r.top}px;width:${Math.abs(x - nav.sx)}px;height:${Math.abs(y - nav.sy)}px`;
    return;
  }
  if (nav.kind === 'place') return;
  /* the plan stays square: there, orbiting slides it instead */
  const eff =
    nav.kind === 'orbit' && (shift || flat) ? 'pan' : nav.kind === 'zoom' && shift && !flat ? 'fov' : nav.kind;
  if (eff !== nav.eff) {
    /* what the drag holds on to: the spot under the pointer for a pan, else the one in the middle of the view */
    nav.eff = eff;
    nav.at = eff === 'pan' ? spot({ clientX: nav.x, clientY: nav.y }) : spot();
    nav.deep = nav.at.clone().sub(camera.position).dot(axes().f);
    if (eff === 'orbit') controls.target.copy(nav.at);
  }
  nav.x = x;
  nav.y = y;
  const { r, u } = axes();
  if (eff === 'orbit') {
    const k = (2 * Math.PI) / h;
    camera.position.copy(orbitAbout(camera.position, controls.target, -dx * k, -dy * k));
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
  } else if (eff === 'pan') {
    const k = flat ? camera.userData.vh / camera.zoom / h : (2 * Math.tan((camera.fov * D2R) / 2) * nav.deep) / h;
    shiftBy(r.multiplyScalar(-dx * k).addScaledVector(u, dy * k));
  } else if (eff === 'zoom') scaleTo(nav.at, Math.exp(dy * DRAG_ZOOM));
  else {
    camera.fov = clamp(camera.fov * Math.exp(dy * 0.003), 10, 110);
    camera.updateProjectionMatrix();
  }
}

/* ---------- camera moves ---------- */
function axes() {
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  return { r: V(e[0], e[1], e[2]), u: V(e[4], e[5], e[6]), f: V(-e[8], -e[9], -e[10]) };
}
const middle = () => {
  const r = renderer.domElement.getBoundingClientRect();
  return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
};
/* what you see at the pointer (or in the middle of the view): the nearest surface or object there, no further off than
   the far side of the venue; over nothing, a point as deep as the middle of the venue */
function spot(e = middle()) {
  camera.updateMatrixWorld();
  setMouse(e);
  const o = ray.ray.origin,
    d = ray.ray.direction;
  if (camera.isOrthographicCamera) return o.clone();
  const { f } = axes(),
    { W, L } = siteDims(),
    deep = V(W / 2, siteH() / 2, L / 2)
      .sub(o)
      .dot(f),
    /* looking out of the venue: keep the depth the last move had */
    mid = (deep > 0.5 ? deep : controls.target.distanceTo(o)) / d.dot(f);
  const s = castRay(
      o,
      d,
      surfaces.filter((q) => !q.isModel).map((q) => q.mesh),
    ),
    p = ray.intersectObjects(pickables, false)[0],
    hit = Math.min(s ? s.distance : Infinity, p ? p.distance : Infinity);
  return V()
    .copy(o)
    .addScaledVector(d, hit < Infinity ? Math.min(hit, Math.max(mid, 0) + Math.hypot(W, L)) : mid);
}
function shiftBy(m) {
  camera.position.add(m);
  controls.target.add(m);
  camera.updateMatrixWorld();
}
/* k times as far from p (under 1 is closer), p staying where it is on screen */
function scaleTo(p, k) {
  const flat = camera.isOrthographicCamera,
    to = V().copy(zoomTo(camera.position, p, k, flat ? 0 : undefined)),
    { W, L } = siteDims();
  if (flat) {
    const tall = (camera.userData.vh / camera.zoom) * k;
    if (tall > FAR || tall < 0.1) return;
    camera.zoom /= k;
    camera.updateProjectionMatrix();
    shiftBy(to.sub(camera.position));
    return;
  }
  if (k > 1 && to.distanceTo(V(W / 2, 0, L / 2)) > FAR) return;
  /* the point it turns about stays in the middle of the view, nearer or further in step */
  const { f } = axes(),
    far = Math.max(0.5, controls.target.distanceTo(camera.position) * k);
  camera.position.copy(to);
  controls.target.copy(to).addScaledVector(f, far);
  camera.updateMatrixWorld();
}
function zoomAt(e, k) {
  scaleTo(spot(e), k);
}
function recentre(e) {
  shiftBy(V().copy(recentreBy(camera.position, spot(e), axes().f)));
}
/* back or forward along the way you are looking until the whole venue, and anything outside it, just fits */
export function zoomExtents() {
  if (camMode === 'top') {
    frameScene(true);
    return;
  }
  if (camMode !== 'orbit') setCam('orbit');
  const { W, L } = siteDims(),
    /* outdoors the height is open sky: only what stands there counts */
    H = S.mode === 'outdoor' ? 0 : siteH(),
    box = new THREE.Box3().setFromObject(G.objs).expandByObject(G.surf);
  box.expandByPoint(V(0, 0, 0)).expandByPoint(V(W, H, L));
  const pts = [box.min, box.max].flatMap((a) =>
      [box.min, box.max].flatMap((b) => [box.min, box.max].map((c) => V(a.x, b.y, c.z))),
    ),
    { r, u, f } = axes(),
    /* a margin, as the toolbar covers the top edge */
    t = Math.tan((camera.fov * D2R) / 2) * 0.85;
  camera.position.copy(fitPersp(pts, r, u, f, t * viewAspect(), t));
  const far = box.getCenter(V()).sub(camera.position).dot(f);
  controls.target.copy(camera.position).addScaledVector(f, far);
  camera.updateMatrixWorld();
}
function standardView(k) {
  setCam('orbit');
  camera.position.copy(controls.target).add(V(...SIDES[k]));
  camera.lookAt(controls.target);
  zoomExtents();
}
/* the box dragged from n to e fills the view */
function zoomWindow(n, e) {
  const w = Math.abs(e.clientX - n.sx),
    h = Math.abs(e.clientY - n.sy),
    cv = renderer.domElement;
  if (Math.max(w, h) < 8) return;
  const at = { clientX: (e.clientX + n.sx) / 2, clientY: (e.clientY + n.sy) / 2 },
    p = spot(at);
  shiftBy(V().copy(recentreBy(camera.position, p, axes().f)));
  scaleTo(p, Math.max(w / cv.clientWidth, h / cv.clientHeight));
  setNavTool(null);
}
/* SketchUp's Position Camera: eyes above the spot pressed, looking at the one let go on (or the way you were looking) */
function stand(n, e) {
  if (!n.from) return;
  const { W, L } = siteDims(),
    x = clamp(n.from.x, 0.3, W - 0.3),
    z = clamp(n.from.z, 0.3, L - 0.3),
    lvl = onBalcony(x, z, 'balcony') && n.from.y > S.th.balH - 0.5 ? 'balcony' : 'floor',
    dragged = Math.hypot(e.clientX - n.sx, e.clientY - n.sy) > 5,
    { f, u } = axes();
  /* straight down on the plan, ahead is up the page */
  const ahead = Math.hypot(f.x, f.z) > 0.1 ? f : u;
  setNavTool(null);
  setCam('person', { spot: true, x, z, lvl, look: dragged ? spot(e) : null, ahead });
}
