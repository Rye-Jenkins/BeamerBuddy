// Camera modes, picking and dragging objects in the 3D view, and the view toolbar buttons.
import { D2R, clamp } from '../core/units.js';
import { PJ } from '../scene/compute.js';
import { onWall } from '../core/openings.js';
import { openingsNow } from '../scene/doors.js';
import { V, baseAt, groundY, personBase, siteDims, slope, floorBase } from '../scene/geometry.js';
import { MODELGEO } from '../scene/model.js';
import { sweep } from '../core/collide.js';
import { PROJ_CLR, SCR_CLR, dragPoints, startsInside, venueHit } from '../scene/collide.js';
import { G, OCAM, PCAM, controls, fitCam, renderer, viewAspect } from '../scene/three.js';
import { save } from '../state/storage.js';
import { S, VIEWONLY, camera, pickables, setCamera, setDraft, setGuideSnap } from '../state/live.js';
import { $, VIEW_HINT, toast } from './dom.js';
import { grabGroup, sitePad, toggleGrouped } from './groups.js';
import { guideDown, guideMove, guideTool, guideUp, setGuideTool, snapToGuides } from './guides.js';
import { handleDrag } from './handles.js';
import { dirty } from './loop.js';
import { setNavTool } from './navigate.js';
import { measDown, measMove, measTool, measUp } from './measure.js';
import { drawDown, drawMove, drawTool, drawUp } from './roomdraw.js';
import { applyAutoMount } from './mounting.js';
import { changed, render, select } from './panel.js';
import { enterWalk, leaveWalk, placeWalk } from './walk.js';
import { crowdDown, crowdMove, crowdTool, crowdUp } from './panels/crowds.js';
/* runs where this section ran before, in start-up order (called from main.js) */
export function initCamera() {
  document.querySelectorAll('#camSeg button').forEach((b) => b.addEventListener('click', () => setCam(b.dataset.v)));
  renderer.domElement.addEventListener('pointerdown', (e) => {
    /* a held handle owns the pointer: a second touch neither picks nor orbits */
    if (camMode === 'pov' || camMode === 'person' || handleDrag) return;
    if (guideTool) {
      guideDown(e);
      return;
    }
    if (measTool) {
      measDown(e);
      return;
    }
    if (drawTool) {
      drawDown(e);
      return;
    }
    if (crowdTool) {
      crowdDown(e);
      return;
    }
    setMouse(e);
    if (VIEWONLY) return;
    const hit = ray.intersectObjects(pickables, false)[0];
    if (!hit) {
      /* only the main button's click deselects: a right-click or a second touch on empty space does not */
      if (e.button === 0 && e.isPrimary) emptyDown = { x: e.clientX, y: e.clientY, t: performance.now() };
      return;
    }
    const pk = hit.object.userData.pick;
    if (pk.kind === 'opn' && !(e.shiftKey && S.sel)) {
      grabOpening(e, pk, hit.point);
      return;
    }
    if (pk.kind === 'opn') {
      toggleGrouped(pk);
      return;
    }
    const arr =
      pk.kind === 'proj'
        ? S.projectors
        : pk.kind === 'scr'
          ? S.screens
          : pk.kind === 'rsr'
            ? S.risers
            : pk.kind === 'frn'
              ? S.furniture
              : S.people;
    const obj = arr.find((o) => o.id === pk.id);
    if (!obj) return;
    const by =
      pk.kind === 'proj'
        ? baseAt(obj.x, obj.z, obj.lvl)
        : pk.kind === 'ppl'
          ? personBase(obj)
          : pk.kind === 'frn'
            ? floorBase(obj)
            : groundY(obj.x, obj.z);
    if (e.shiftKey && S.sel && S.sel.id !== obj.id) {
      toggleGrouped(pk);
      return;
    }
    const plane = S.mode === 'outdoor' ? groundPlane() : new THREE.Plane(V(0, 1, 0), -by);
    const gp = V();
    if (!ray.ray.intersectPlane(plane, gp)) return;
    const walls = (pk.kind === 'proj' || pk.kind === 'scr') && !obj.pastWalls && !startsInside(obj, pk.kind);
    drag = {
      plane,
      pk,
      obj,
      ox: obj.x - gp.x,
      oz: obj.z - gp.z,
      moved: false,
      sx: e.clientX,
      sy: e.clientY,
      id: e.pointerId,
      walls,
      grp: grabGroup(obj),
    };
    controls.enabled = false;
    renderer.domElement.setPointerCapture(e.pointerId);
    if (!S.sel || S.sel.id !== obj.id) select(pk.kind, obj.id);
  });
  renderer.domElement.addEventListener('pointermove', guideMove);
  renderer.domElement.addEventListener('pointermove', measMove);
  renderer.domElement.addEventListener('pointerup', measUp);
  renderer.domElement.addEventListener('pointermove', drawMove);
  renderer.domElement.addEventListener('pointerup', drawUp);
  renderer.domElement.addEventListener('pointermove', crowdMove);
  renderer.domElement.addEventListener('pointerup', crowdUp);
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!drag) return;
    /* a tap that wobbles selects; it doesn't move the object */
    if (!drag.moved && e.pointerType === 'touch' && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < slop(e))
      return;
    setMouse(e);
    const gp = V();
    if (!ray.ray.intersectPlane(drag.plane, gp)) return;
    if (drag.wall) {
      slideOpening(gp);
      return;
    }
    const { W, L } = siteDims();
    const pad = sitePad();
    moveTo(clamp(gp.x + drag.ox, -pad, W + pad), clamp(gp.z + drag.oz, -pad, L + pad));
    const bx = drag.obj.x,
      bz = drag.obj.z;
    snapToGuides(drag.pk.kind, drag.obj, e.altKey);
    /* a guide snap can't jump a wall either */
    if ((drag.walls || drag.grp) && (drag.obj.x !== bx || drag.obj.z !== bz)) {
      const sx = drag.obj.x,
        sz = drag.obj.z;
      drag.obj.x = bx;
      drag.obj.z = bz;
      moveTo(sx, sz);
    }
    drag.moved = true;
    setDraft(true);
    if (drag.grp) drag.grp.follow();
    if (drag.pk.kind === 'scr' || drag.pk.kind === 'rsr' || (drag.grp && drag.grp.surf)) {
      dirty.surf = true;
    }
    dirty.objs = true;
    dirty.compute = true;
  });
  renderer.domElement.addEventListener('pointerup', endDrag);
  /* a click (not an orbit drag) on empty space deselects */
  renderer.domElement.addEventListener('pointerup', (e) => {
    const d = emptyDown;
    emptyDown = null;
    if (!d || !S.sel) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < slop(e) && performance.now() - d.t < 400)
      select(S.sel.kind, null);
  });
  renderer.domElement.addEventListener('pointercancel', () => (emptyDown = null));
  renderer.domElement.addEventListener('pointercancel', endDrag);
  $('#guideBtn').addEventListener('click', () => setGuideTool(!guideTool));
  try {
    fastCam = localStorage.getItem('throwline:fastcam') !== '0';
  } catch (e) {}
  $('#fastBtn').setAttribute('aria-pressed', fastCam);
  $('#fastBtn').addEventListener('click', () => {
    fastCam = !fastCam;
    $('#fastBtn').setAttribute('aria-pressed', fastCam);
    try {
      localStorage.setItem('throwline:fastcam', fastCam ? '1' : '0');
    } catch (e) {}
  });
  /* the drop-down menus (More, View options) close on a click elsewhere, or Escape (focus goes back to the button) */
  document.querySelectorAll('.vmenu').forEach((vm) => {
    document.addEventListener('pointerdown', (e) => {
      if (vm.open && !vm.contains(e.target) && !e.target.closest('.helppop')) vm.open = false;
    });
    vm.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !vm.open) return;
      e.stopPropagation();
      vm.open = false;
      $('summary', vm).focus();
    });
    vm.addEventListener('focusout', (e) => {
      const to = e.relatedTarget;
      if (to && !vm.contains(to) && !to.closest('.helppop')) vm.open = false;
    });
    /* an action closes its menu; switches and tools with a state leave it open */
    vm.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.classList.contains('helpbtn')) return;
      if (!b.hasAttribute('aria-pressed') || b.dataset.nav || b.id === 'guideBtn') vm.open = false;
    });
  });
  $('#beamBtn').addEventListener('click', () => {
    S.beams = !S.beams;
    $('#beamBtn').setAttribute('aria-pressed', S.beams);
    dirty.compute = true;
    save();
  });
}
/* ============================== CAMERA, PICKING, DRAG ============================== */
export let camMode = 'orbit';
export function frameScene(top, aspect = viewAspect()) {
  const { W, L } = siteDims();
  const H =
    S.mode === 'indoor'
      ? S.room.H
      : S.mode === 'theatre'
        ? S.th.houseH
        : S.mode === 'model' && MODELGEO
          ? MODELGEO.size[1]
          : 10;
  const c = V(W / 2, H * 0.35, L / 2);
  controls.target.copy(c);
  const D = Math.max(W, L);
  if (top) {
    /* straight down, front wall (z = 0) at the top; fit the whole site with a margin */
    c.y = 0;
    controls.target.copy(c);
    camera.position.set(W / 2, H + D + 20, L / 2 + 0.001);
    camera.up.set(0, 1, 0);
    camera.userData.vh = Math.max(L, W / aspect) * 1.3;
    camera.zoom = 1;
    fitCam(camera, aspect);
  } else {
    camera.position.set(W * 1.05, H * 1.6 + D * 0.35, L * 1.35);
    camera.up.set(0, 1, 0);
    camera.fov = 50;
    camera.updateProjectionMatrix();
  }
  if (controls.object === camera) controls.update();
}
/* from: with 'person' (Walk), the person to start from, or a spot picked with Stand here */
export function setCam(m, from) {
  leaveWalk();
  camMode = m;
  G.beams.visible = m !== 'person';
  G.aux.children.forEach((o) => {
    if (o.userData.outside) o.visible = m === 'person';
  });
  document
    .querySelectorAll('#camSeg button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === m ? 'true' : 'false'));
  controls.enabled = m !== 'pov' && m !== 'person';
  /* Top: plan camera, drags pan instead of orbiting so the plan stays square */
  const want = m === 'top' ? OCAM : PCAM;
  if (camera !== want) {
    setCamera(want);
    controls.object = want;
  }
  controls.enableRotate = m !== 'top';
  setNavTool(null);
  if (m === 'orbit') frameScene(false);
  if (m === 'top') frameScene(true);
  if (m === 'pov') {
    const p = (S.sel && S.sel.kind === 'proj' && S.projectors.find((x) => x.id === S.sel.id)) || S.projectors[0];
    if (!p) {
      toast('Add a projector first');
      setCam('orbit');
      return;
    }
    povId = p.id;
    $('#hint').textContent = `Looking through ${p.name}’s lens · choose 3D to leave`;
  } else if (m === 'person') enterWalk(from);
  else $('#hint').textContent = VIEW_HINT;
}
export let povId = null;
export function updatePOV() {
  if (camMode === 'pov') {
    const q = PJ.find((x) => x.p.id === povId);
    if (!q) {
      setCam('orbit');
      return;
    }
    camera.position.copy(q.L);
    camera.up.copy(q.u);
    camera.lookAt(q.L.clone().add(q.f));
    const ha = Math.max(Math.abs(q.cy + q.Hc / 2), Math.abs(q.cy - q.Hc / 2)),
      wa = Math.max(Math.abs(q.cx + q.Wc / 2), Math.abs(q.cx - q.Wc / 2));
    const need = Math.max(ha, wa / camera.aspect);
    camera.fov = clamp((2 * Math.atan(need * 1.12)) / D2R, 5, 150);
    camera.updateProjectionMatrix();
  }
  if (camMode === 'person') placeWalk();
}
export const ray = new THREE.Raycaster(),
  mouse = new THREE.Vector2();
export function setMouse(e) {
  const r = renderer.domElement.getBoundingClientRect();
  mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  ray.setFromCamera(mouse, camera);
}
export function groundPlane() {
  const s = slope(),
    d = S.site.dir * D2R;
  const { W, L } = siteDims();
  const n = V(-s * Math.sin(d), 1, -s * Math.cos(d)).normalize();
  return new THREE.Plane().setFromNormalAndCoplanarPoint(n, V(W / 2, 0, L / 2));
}
/* how far (px) a press may wander and still be a click; fingers wander more */
export const slop = (e) => (e.pointerType === 'touch' ? 12 : 5);
export let drag = null;
let emptyDown = null;
/* take hold of a door or opening at the point pressed: it slides along its wall, within the wall's ends */
function grabOpening(e, pk, at) {
  const x = openingsNow().find((a) => a.o.id === pk.id);
  if (!x || !x.p) return;
  drag = {
    plane: new THREE.Plane(V(0, 1, 0), -at.y),
    pk,
    obj: x.o,
    wall: x.wall,
    off: x.p.x0 - alongWall(x.wall, at),
    moved: false,
    sx: e.clientX,
    sy: e.clientY,
    id: e.pointerId,
  };
  controls.enabled = false;
  renderer.domElement.setPointerCapture(e.pointerId);
  if (!S.sel || S.sel.id !== pk.id) select('opn', pk.id);
}
function alongWall(w, p) {
  const [x, z] = onWall(w, 1);
  return (p.x - w.a[0]) * (x - w.a[0]) + (p.z - w.a[1]) * (z - w.a[1]);
}
function slideOpening(p) {
  const { obj, wall, off } = drag,
    at = +clamp(alongWall(wall, p) + off, 0, wall.len - obj.w).toFixed(3);
  if (at === obj.at) return;
  obj.at = at;
  drag.moved = true;
  setDraft(true);
  dirty.surf = dirty.objs = dirty.compute = true;
}
/* move the dragged object toward (x, z); a projector or screen stops at walls and slides along them */
function moveTo(x, z) {
  slideTo(drag.obj, drag.pk.kind, drag.walls, x, z, drag.grp);
}
/* move o (of kind k) toward (x, z), stopping at walls and sliding along them when walls is set; the handles' X and Z
   arrows use it too. With grp (from grabGroup) the whole group moves, as far as all of it can go */
export function slideTo(o, k, walls, x, z, grp) {
  const hit = walls && venueHit(k === 'proj' ? PROJ_CLR : SCR_CLR);
  if (hit) {
    const { y, pts } = dragPoints(o, k);
    const r = sweep({ x: o.x, y, z: o.z }, { x, y, z }, hit, pts);
    x = r.x;
    z = r.z;
  }
  if (grp) ({ x, z } = grp.limit(x, z));
  o.x = +x.toFixed(3);
  o.z = +z.toFixed(3);
  if (grp) grp.follow();
}
export const endDrag = () => {
  guideUp();
  if (!drag) return;
  const was = drag;
  drag = null;
  setGuideSnap(null);
  controls.enabled = camMode === 'orbit' || camMode === 'top';
  setDraft(false);
  if (was.moved) {
    if (was.pk.kind === 'proj' && was.obj.autoMount) applyAutoMount(was.obj);
    changed(['scr', 'rsr', 'opn'].includes(was.pk.kind) || (was.grp && was.grp.surf) ? 'surf' : 'obj');
    render();
  }
};
export let fastCam = true;
