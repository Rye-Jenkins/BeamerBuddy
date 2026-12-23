// 3D objects for projectors, people, furniture and risers.
import { D2R, PI } from '../core/units.js';
import {
  V,
  arcOf,
  arcVOf,
  floorBase,
  groundY,
  lensPos,
  seatUnder,
  personBase,
  riserMatrix,
  screenMatrix,
  screenWorld,
} from './geometry.js';
import { FURN } from '../core/furniture.js';
import { isDoorway, leafOf, onWall } from '../core/openings.js';
import { openingsNow } from './doors.js';
import { disposeGroup } from './surfaces.js';
import { FAR, figMat, figureFor } from './figures.js';
import { G, TC } from './three.js';
import { PT } from '../state/plan.js';
import { groupOf } from '../state/groups.js';
import { S, pickables, setPickables } from '../state/live.js';
import { projBody } from '../ui/dimensions.js';
import { buildGuides } from '../ui/guides.js';
/* the frame round a door or opening (what you click to pick it), a door's handle, and its swing drawn on the floor */
function buildOpening({ o, p, wall }, sel) {
  const g = new THREE.Group(),
    mat = new THREE.MeshLambertMaterial({ color: sel ? TC['--accent'] : TC['--edge'] }),
    F = 0.06,
    { w, h } = o;
  const [x, z] = onWall(wall, p.x0);
  g.position.set(x, p.y0, z);
  g.rotation.y = -Math.atan2(wall.b[1] - wall.a[1], wall.b[0] - wall.a[0]);
  const bar = (cx, cy, lx, ly) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(lx, ly, 0.1), mat);
    m.position.set(cx, cy, 0);
    m.userData.pick = { kind: 'opn', id: o.id };
    pickables.push(m);
    g.add(m);
  };
  bar(-F / 2, h / 2, F, h);
  bar(w + F / 2, h / 2, F, h);
  bar(w / 2, h + F / 2, w + 2 * F, F);
  if (p.y0 > 0.02) bar(w / 2, -F / 2, w + 2 * F, F);
  G.objs.add(g);
  if (o.kind !== 'door') return;
  const L = leafOf(o, p, wall),
    d = o.open ? L.s : L.c,
    knob = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 10), mat);
  knob.position.set(L.h[0] + d[0] * w * 0.92, p.y0 + Math.min(1, h / 2), L.h[1] + d[1] * w * 0.92);
  /* the handle's axis runs through the leaf */
  knob.quaternion.setFromUnitVectors(V(0, 1, 0), V(-d[1], 0, d[0]));
  G.objs.add(knob);
  const leaf = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, 0.045)),
    new THREE.LineBasicMaterial({ color: sel ? TC['--accent'] : TC['--edge'] }),
  );
  leaf.position.set(L.h[0] + (d[0] * w) / 2, p.y0 + h / 2, L.h[1] + (d[1] * w) / 2);
  leaf.rotation.y = -Math.atan2(d[1], d[0]);
  G.objs.add(leaf);
  if (!isDoorway(o)) return;
  const at = (a, b) => V(L.h[0] + (L.c[0] * a + L.s[0] * b) * w, 0.02, L.h[1] + (L.c[1] * a + L.s[1] * b) * w),
    pts = [at(0, 0)];
  for (let i = 0; i <= 16; i++) pts.push(at(Math.sin((i * PI) / 32), Math.cos((i * PI) / 32)));
  G.objs.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: sel ? TC['--accent'] : TC['--edge'] }),
    ),
  );
}
/* a cylinder with softened edges, standing on y = 0 */
function softCyl(sx, sy, sz) {
  const R = sx / 2,
    r = Math.min(0.06, R * 0.4, sy * 0.3),
    pts = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (PI / 2);
    pts.push(new THREE.Vector2(R - r + r * Math.sin(a), r - r * Math.cos(a)));
  }
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (PI / 2);
    pts.push(new THREE.Vector2(R - r + r * Math.cos(a), sy - r + r * Math.sin(a)));
  }
  pts.push(new THREE.Vector2(0, sy));
  return new THREE.LatheGeometry(pts, 32).scale(1, 1, sz / sx);
}
/* a piece of furniture from the same shapes that block its light (core/furniture.js) */
function buildFurniture(f, sel) {
  const g = new THREE.Group(),
    mat = new THREE.MeshLambertMaterial({ color: sel ? TC['--accent'] : TC['--prop'] });
  for (const [shape, cx, cy, cz, sx, sy, sz] of FURN[f.kind].parts) {
    const [w, h, d] = [sx * f.w, sy * f.h, sz * f.d];
    const geo =
      shape === 'cyl'
        ? softCyl(w, h, d).translate(0, -h / 2, 0)
        : shape === 'ball'
          ? new THREE.SphereGeometry(0.5, 32, 20).scale(w, h, d)
          : new THREE.BoxGeometry(w, h, d);
    geo.translate(cx * f.w, cy * f.h, cz * f.d);
    /* a bean bag lies flat on the floor */
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, 0);
    const m = new THREE.Mesh(geo, mat);
    m.userData.pick = { kind: 'frn', id: f.id };
    pickables.push(m);
    g.add(m);
  }
  g.position.set(f.x, floorBase(f), f.z);
  g.rotation.y = (f.yaw || 0) * D2R;
  G.objs.add(g);
}
/* ---------- objects (projectors, people) ---------- */
export function buildObjects() {
  /* the selected object, and what it moves with */
  const grp = S.sel && groupOf(S.sel.id),
    marked = (o) => !!S.sel && (S.sel.id === o.id || (!!grp && grp.ids.includes(o.id)));
  disposeGroup(G.objs);
  setPickables(pickables.filter((m) => m.userData.surfKey));
  buildGuides();
  for (const x of openingsNow()) if (x.p) buildOpening(x, marked(x.o));
  for (const f of S.furniture || []) buildFurniture(f, marked(f));
  for (const p of S.projectors) {
    const g = new THREE.Group();
    const [bw, bh, bd] = projBody(p);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(bw, bh, bd),
      new THREE.MeshLambertMaterial({ color: new THREE.Color(p.color), transparent: !p.on, opacity: p.on ? 1 : 0.35 }),
    );
    body.position.set(0, 0, bd / 2);
    g.add(body);
    const lensM = new THREE.Mesh(
      new THREE.CylinderGeometry(bh * 0.33, bh * 0.38, 0.12, 20),
      new THREE.MeshLambertMaterial({ color: 0x222222 }),
    );
    lensM.rotation.x = PI / 2;
    lensM.position.set(0, 0, -0.05);
    g.add(lensM);
    const L = lensPos(p);
    g.position.copy(L);
    g.rotation.set(p.pitch * D2R, p.yaw * D2R, p.roll * D2R, 'YXZ');
    body.userData.pick = { kind: 'proj', id: p.id };
    pickables.push(body);
    // stand / drop line to ground
    const gy = groundY(p.x, p.z);
    const lg = new THREE.BufferGeometry().setFromPoints([V(p.x, gy, p.z), V(p.x, L.y, p.z)]);
    G.objs.add(
      new THREE.Line(
        lg,
        new THREE.LineDashedMaterial({ color: TC['--edge'], dashSize: 0.15, gapSize: 0.1 }),
      ).computeLineDistances(),
    );
    G.objs.add(g);
    if (marked(p)) {
      g.updateMatrixWorld(true);
      G.objs.add(new THREE.BoxHelper(body, TC['--accent']));
    }
  }
  for (const ss of S.screens.filter(marked)) {
    const M = screenMatrix(ss);
    const pts = [];
    const K = arcOf(ss) ? 64 : 1,
      J = arcVOf(ss) ? 64 : 1;
    for (let k = 0; k <= K; k++) pts.push(screenWorld(ss, k / K, 0, M).p);
    for (let j = 1; j <= J; j++) pts.push(screenWorld(ss, 1, j / J, M).p);
    for (let k = K - 1; k >= 0; k--) pts.push(screenWorld(ss, k / K, 1, M).p);
    for (let j = J - 1; j >= 0; j--) pts.push(screenWorld(ss, 0, j / J, M).p);
    const n = screenWorld(ss, 0.5, 0.5, M).n.multiplyScalar(0.03);
    pts.forEach((p) => p.add(n));
    G.objs.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: TC['--accent'] }),
      ),
    );
  }
  for (const sr of (S.risers || []).filter(marked)) {
    const bx = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(sr.w + 0.02, sr.h + 0.02, sr.d + 0.02)),
      new THREE.LineBasicMaterial({ color: TC['--accent'] }),
    );
    bx.applyMatrix4(new THREE.Matrix4().makeTranslation(0, sr.h / 2, 0));
    bx.applyMatrix4(riserMatrix(sr));
    G.objs.add(bx);
  }
  for (const h of S.people) {
    const t = PT[h.type] || PT.standing;
    const H = personH(h);
    const r = t.r;
    const g = new THREE.Group();
    const selP = marked(h);
    const mat = new THREE.MeshLambertMaterial({ color: selP ? TC['--accent'] : TC['--person'] });
    const pmat = new THREE.MeshLambertMaterial({ color: TC['--prop'] });
    const smat = new THREE.MeshLambertMaterial({ color: TC['--edge'] });
    const headR = Math.min(0.11, H * 0.08);
    /* shoulders wider than chest, and a nose, so you can see which way someone faces (display only: shadow checks use round capsules) */
    const fig = figureFor(h);
    if (fig) {
      const lod = new THREE.LOD();
      [fig.geo, fig.far].forEach((geo, i) => {
        const m = new THREE.Mesh(geo, selP ? mat : figMat);
        m.scale.setScalar(H / fig.h);
        lod.addLevel(m, i * FAR);
      });
      g.add(lod);
    } else {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.9, H - headR * 2.2, 14), mat);
      body.position.y = (H - headR * 2.2) / 2;
      body.scale.z = 0.7;
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(headR, 14, 10), mat);
      head.position.y = H - headR;
      g.add(head);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(headR * 0.5, headR * 1.3, 8), smat);
      nose.rotation.x = PI / 2;
      nose.position.set(0, H - headR * 1.05, headR * 1.35);
      g.add(nose);
    }
    if (t.seat === 'chair' && !seatUnder(h)) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), smat);
      c.position.set(0, 0.225, -0.12);
      g.add(c);
    }
    if (t.seat === 'stool') {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.5, 14), smat);
      c.position.set(0, 0.25, -0.1);
      g.add(c);
    }
    if (t.seat === 'wheel') {
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 8, 24), smat);
      w.rotation.y = PI / 2;
      w.position.set(r * 0.9, 0.3, 0);
      g.add(w);
      const w2 = w.clone();
      w2.position.x = -r * 0.9;
      g.add(w2);
    }
    if (h.type === 'arms' && !fig) {
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 8), mat);
      a.position.set(0.18, H - 0.35, 0);
      g.add(a);
      const a2 = a.clone();
      a2.position.x = -0.18;
      g.add(a2);
    }
    (t.props || []).forEach((pr) => {
      const a = V(pr[0], pr[1], pr[2]),
        b = V(pr[3], pr[4], pr[5]);
      const len = Math.max(0.01, a.distanceTo(b));
      const thin = pr[6] < 0.06 && Math.abs(pr[1] - pr[4]) < 0.01;
      const m = thin
        ? new THREE.Mesh(new THREE.CylinderGeometry(len / 2, len / 2, 0.015, 24), pmat)
        : new THREE.Mesh(new THREE.CylinderGeometry(pr[6], pr[6], len, 16), pr[6] < 0.05 ? smat : pmat);
      m.position.copy(a.clone().add(b).multiplyScalar(0.5));
      if (!thin) m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
      g.add(m);
    });
    g.position.set(h.x, personBase(h), h.z);
    g.rotation.y = (h.yaw || 0) * D2R;
    g.traverse((o) => {
      if (o.isMesh) {
        o.userData.pick = { kind: 'ppl', id: h.id };
        pickables.push(o);
      }
    });
    G.objs.add(g);
  }
}
export function personH(h) {
  const t = PT[h.type] || PT.standing;
  return h.hh ? h.hh : t.h;
}
