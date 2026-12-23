// Sampled surface grids built from the scene: every point where brightness is worked out.
import { D2R, clamp } from '../core/units.js';
import { gridLines, inHole, leafOf } from '../core/openings.js';
import { clampToShape, clipToShape, floorParts, gridOnShape, inShape } from '../core/outline.js';
import { openingsNow, roomWalls } from './doors.js';
import {
  V,
  arcOf,
  arcVOf,
  groundY,
  riserFaces,
  riserMatrix,
  roomPts,
  screenMatrix,
  screenWorld,
  siteDims,
  slope,
} from './geometry.js';
import { G, TC } from './three.js';
import { buildModelSurfaces } from './model.js';
import { buildOccluders, buildTheatre } from './venue.js';
import { S, pickables, setPickables, setSurfaces, surfaces } from '../state/live.js';
import { camMode } from '../ui/camera.js';
/* ---------- surfaces (sampled grids) ---------- */
/* materials are left to the garbage collector: disposing the last one of a kind deletes its GPU shader program, and
   groups are rebuilt every frame of a drag, so the shaders would be compiled again each time */
export function disposeGroup(g) {
  g.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
  });
  while (g.children.length) g.remove(g.children[0]);
}
/* a sampled grid's raycast: three.js tests every triangle of the grid for every ray, so first find the rows whose box the
   ray crosses, then the short runs of cells in them (a row of a 360° screen boxes in the whole room), and test only
   those. Same hits as three.js's own, in the same order. Grid points are world positions (no mesh transform). starts:
   where each cell begins in the index, for a grid cut to a drawn room */
const RUN = 16;
function gridRaycast(nu, nv, P, idx, starts) {
  let rows = null;
  const build = () => {
    rows = [];
    for (let j = 0; j < nv - 1; j++) {
      const row = { box: new THREE.Box3(), runs: [] };
      for (let i = 0; i < nu - 1; i += RUN) {
        const n = Math.min(RUN, nu - 1 - i),
          a = (j * nu + i) * 3,
          b = a + nu * 3,
          len = (n + 1) * 3,
          cell = j * (nu - 1) + i,
          start = starts ? starts[cell] : cell * 6,
          count = starts ? starts[cell + n] - start : n * 6;
        const box = new THREE.Box3();
        if (starts) for (let k = start; k < start + count; k++) box.expandByPoint(V().fromArray(P, idx[k] * 3));
        else {
          box.setFromArray(P.subarray(a, a + len));
          box.union(new THREE.Box3().setFromArray(P.subarray(b, b + len)));
        }
        /* padded: a flat grid's box has no thickness, and rounding must not lose a hit on its edge */
        box.expandByScalar(1e-3);
        row.box.union(box);
        row.runs.push({ box, start, count });
      }
      rows.push(row);
    }
  };
  return function (rc, hits) {
    if (!rows) build();
    const g = this.geometry;
    for (const row of rows) {
      if (!rc.ray.intersectsBox(row.box)) continue;
      for (const r of row.runs) {
        if (!rc.ray.intersectsBox(r.box)) continue;
        g.setDrawRange(r.start, r.count);
        THREE.Mesh.prototype.raycast.call(this, rc, hits);
      }
    }
    g.setDrawRange(0, Infinity);
  };
}
/* holes: { len, H, list } for a wall with openings: its grid gets lines exactly on their edges and no cells inside them.
   plan: { W, L, parts, cells, extra } for a drawn room's floor or ceiling (gridOnShape): the points along the walls
   follow the grid's own, and are left out of the figures (edgeN of them), as are those outside the room (out) */
export function makeSurface(key, kind, label, nu, nv, fn, gain, ref, owner, pick, holes, plan) {
  let at = null,
    hole = null,
    holeN = 0;
  if (holes) {
    const { len, H, list } = holes;
    at = {
      x: gridLines(
        nu,
        len,
        list.flatMap((h) => [h.x0, h.x1]),
      ),
      y: gridLines(
        nv,
        H,
        list.flatMap((h) => [h.y0, h.y1]),
      ),
      list,
    };
    nu = at.x.length;
    nv = at.y.length;
    hole = new Uint8Array(nu * nv);
    for (let k = 0; k < nu * nv; k++) if (inHole(list, at.x[k % nu], at.y[Math.floor(k / nu)])) holeN += hole[k] = 1;
  }
  const N = nu * nv + (plan ? plan.extra.length : 0),
    P = new Float32Array(N * 3),
    Nn = new Float32Array(N * 3);
  const put = (k, r) => {
    P[k * 3] = r.p.x;
    P[k * 3 + 1] = r.p.y;
    P[k * 3 + 2] = r.p.z;
    Nn[k * 3] = r.n.x;
    Nn[k * 3 + 1] = r.n.y;
    Nn[k * 3 + 2] = r.n.z;
  };
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++)
      put(j * nu + i, at ? fn(at.x[i] / holes.len, at.y[j] / holes.H) : fn(i / (nu - 1), j / (nv - 1)));
  if (plan) plan.extra.forEach(([x, z], i) => put(nu * nv + i, fn(x / plan.W, z / plan.L)));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const col = new Float32Array(N * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const a0 = V(P[0], P[1], P[2]),
    a1 = V(P[3], P[4], P[5]),
    a2 = V(P[nu * 3], P[nu * 3 + 1], P[nu * 3 + 2]);
  const gn = a1.clone().sub(a0).cross(a2.clone().sub(a0));
  const n0 = V(Nn[0], Nn[1], Nn[2]);
  /* a drawn room's first grid points may all sit on one corner, so its floor goes by its normal */
  const flip = plan ? n0.y > 0 : gn.dot(n0) < 0;
  const idx = [],
    starts = plan && [0];
  if (plan)
    for (const c of plan.cells) {
      for (let i = 0; i < c.length; i += 3) idx.push(c[i], c[i + (flip ? 2 : 1)], c[i + (flip ? 1 : 2)]);
      starts.push(idx.length);
    }
  for (let j = 0; !plan && j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i,
        b = a + 1,
        c = a + nu,
        d = c + 1;
      /* a cell in a hole keeps its place in the index (gridRaycast counts on it) but has no area */
      if (at && inHole(at.list, (at.x[i] + at.x[i + 1]) / 2, (at.y[j] + at.y[j + 1]) / 2)) idx.push(a, a, a, a, a, a);
      else if (flip) idx.push(a, d, b, a, c, d);
      else idx.push(a, b, d, a, d, c);
    }
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: kind === 'screen' ? THREE.DoubleSide : THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.surfKey = key;
  mesh.raycast = gridRaycast(nu, nv, P, idx, starts);
  if (pick) {
    mesh.userData.pick = pick;
    pickables.push(mesh);
  }
  G.surf.add(mesh);
  return {
    key,
    kind,
    label,
    owner,
    rear: !!(kind === 'screen' && ref && ref.rear),
    nu,
    nv,
    N,
    P,
    N3: Nn,
    col,
    mesh,
    gain,
    ref,
    E: new Float32Array(N),
    cnt: new Uint8Array(N),
    src: new Int8Array(N),
    sh: new Uint8Array(N),
    at,
    hole,
    holeN,
    plan,
    edgeN: N - nu * nv,
  };
}
/* a door's leaf: two faces that take light, one for each side, standing open or closed in its doorway */
function buildLeaf({ o, p, wall }, step, gain) {
  const { h, c, s } = leafOf(o, p, wall),
    d = o.open ? s : c,
    nn = o.open ? c : s,
    n = (a) => clamp(Math.round(a / step), 6, 48);
  for (const [side, k] of [
    ['a', 1],
    ['b', -1],
  ])
    surfaces.push(
      makeSurface(
        `op:${o.id}:${side}`,
        'room',
        o.name,
        n(o.w),
        n(o.h),
        (u, v) => ({
          p: V(h[0] + d[0] * u * o.w + nn[0] * 0.02 * k, p.y0 + v * o.h, h[1] + d[1] * u * o.w + nn[1] * 0.02 * k),
          n: V(nn[0] * k, 0, nn[1] * k),
        }),
        gain,
        null,
        'op:' + o.id,
        { kind: 'opn', id: o.id },
      ),
    );
}
export function buildSurfaces() {
  disposeGroup(G.surf);
  disposeGroup(G.aux);
  setSurfaces([]);
  setPickables(pickables.filter((m) => !m.userData.surfKey));
  const q = S.quality === 'fine' ? 1 : 0.55;
  const step = 0.07 / q;
  for (const s of S.screens) {
    const M = screenMatrix(s);
    const len = arcOf(s) ? arcOf(s) * s.R : s.w,
      ht = arcVOf(s) ? arcVOf(s) * s.R : s.h;
    const nu = clamp(Math.round(len / step), 16, arcOf(s) ? 260 : 180),
      nv = clamp(Math.round(ht / step), 10, arcVOf(s) ? 200 : 140);
    surfaces.push(
      makeSurface(
        'scr:' + s.id,
        'screen',
        s.name,
        nu,
        nv,
        (u, v) => screenWorld(s, u, v, M),
        s.gain,
        s,
        'scr:' + s.id,
        { kind: 'scr', id: s.id },
      ),
    );
  }
  for (const r of S.risers || []) {
    const M = riserMatrix(r);
    const nrot = new THREE.Matrix3().setFromMatrix4(M);
    for (const [fk, fl, a, b, fn, n] of riserFaces(r)) {
      const nn = V(...n)
        .applyMatrix3(nrot)
        .normalize();
      surfaces.push(
        makeSurface(
          'rs:' + r.id + ':' + fk,
          'riser',
          r.name + ' ' + fl,
          clamp(Math.round(a / (step * 1.4)), 3, 48),
          clamp(Math.round(b / (step * 1.4)), 3, 48),
          (u, v) => ({ p: V(...fn(u, v)).applyMatrix4(M), n: nn }),
          r.gain,
          r,
          'rs:' + r.id,
          { kind: 'rsr', id: r.id },
        ),
      );
    }
  }
  const rs = 0.22 / q;
  if (S.mode === 'indoor') {
    const { H } = S.room,
      { W, L } = siteDims(),
      pts = roomPts();
    const R = S.room;
    const n = (a) => clamp(Math.round(a / rs), 8, 90);
    const mk = (k, lab, a, b, fn, g, list = [], plan) => {
      const cut = list.length > 0;
      const sf = makeSurface(
        k,
        'room',
        lab,
        n(a),
        n(b),
        fn,
        g,
        null,
        cut ? k : null,
        null,
        cut && { len: a, H: b, list },
        plan,
      );
      surfaces.push(sf);
      return sf;
    };
    /* floor and ceiling: a grid over the bounding rectangle. In a drawn room its points outside are pulled onto the
       nearest wall and left out of the figures (out), and its cells are cut along the walls */
    const plan = pts && { W, L, parts: floorParts(pts), ...gridOnShape(pts, W, L, n(W), n(L)) };
    const plane = (k, lab, y, ny, g) => {
      const sf = mk(
        k,
        lab,
        W,
        L,
        (u, v) => {
          const [x, z] = pts ? clampToShape(pts, u * W, v * L) : [u * W, v * L];
          return { p: V(x, y, z), n: V(0, ny, 0) };
        },
        g,
        [],
        plan,
      );
      if (pts) {
        sf.out = new Uint8Array(sf.N).fill(1);
        for (let j = 0; j < sf.nv; j++)
          for (let i = 0; i < sf.nu; i++)
            sf.out[j * sf.nu + i] = inShape(pts, (i / (sf.nu - 1)) * W, (j / (sf.nv - 1)) * L) ? 0 : 1;
      }
    };
    if (R.floor) plane('floor', 'Floor', 0, 1, R.floorGain);
    if (R.ceil) plane('ceil', 'Ceiling', H, -1, R.ceilGain);
    const walls = roomWalls(),
      ops = openingsNow(walls).filter((x) => x.p);
    if (R.walls)
      walls.forEach((w) => {
        const { a, b, n: nn } = w;
        const sf = mk(
          w.key,
          w.label,
          w.len,
          H,
          (u, v) => ({ p: V(a[0] + (b[0] - a[0]) * u, v * H, a[1] + (b[1] - a[1]) * u), n: V(nn[0], 0, nn[1]) }),
          R.wallGain,
          ops.filter((x) => x.wall === w).map((x) => x.p),
        );
        if (!ops.length) return;
        /* the outside of the walls, for anyone who walks out through a doorway */
        const back = new THREE.Mesh(
          sf.mesh.geometry,
          new THREE.MeshBasicMaterial({ color: TC['--edge'], side: THREE.BackSide }),
        );
        back.userData.outside = true;
        back.visible = camMode === 'person';
        G.aux.add(back);
      });
    ops.filter((x) => x.o.kind === 'door').forEach((x) => buildLeaf(x, step * 2, R.wallGain));
    /* the room's edges: round the floor and ceiling, and up each corner */
    const C = pts || [
        [0, 0],
        [W, 0],
        [W, L],
        [0, L],
      ],
      ep = [];
    C.forEach(([x, z], i) => {
      const [x1, z1] = C[(i + 1) % C.length];
      ep.push(x, 0, z, x1, 0, z1, x, H, z, x1, H, z1, x, 0, z, x, H, z);
    });
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    const box = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: TC['--edge'] }));
    box.userData.vedge = true;
    G.aux.add(box);
  } else if (S.mode === 'model') {
    buildModelSurfaces(q);
  } else if (S.mode === 'theatre') {
    buildTheatre(rs);
  } else {
    const { W, L } = S.site;
    const s = slope(),
      d = S.site.dir * D2R;
    const nrm = V(-s * Math.sin(d), 1, -s * Math.cos(d)).normalize();
    const n = (a) => clamp(Math.round(a / (rs * 2.2)), 12, 110);
    surfaces.push(
      makeSurface(
        'ground',
        'room',
        'Ground',
        n(W),
        n(L),
        (u, v) => ({ p: V(u * W, groundY(u * W, v * L), v * L), n: nrm }),
        S.site.gain,
        null,
        null,
        null,
      ),
    );
  }
  // grid lines following ground
  const { W, L } = siteDims();
  const pts = [];
  if (S.mode !== 'theatre' && S.mode !== 'model') {
    const st = S.mode === 'outdoor' ? 5 : 1;
    const lift = 0.004;
    const shape = S.mode === 'indoor' && roomPts();
    /* a line across the plan, cut to a drawn room's floor */
    const line = (x0, z0, x1, z1) => {
      const segs = shape
        ? clipToShape(shape, [x0, z0], [x1, z1])
        : [
            [
              [x0, z0],
              [x1, z1],
            ],
          ];
      for (const [[a, b], [c, d]] of segs) pts.push(a, groundY(a, b) + lift, b, c, groundY(c, d) + lift, d);
    };
    for (let x = 0; x <= W + 1e-6; x += st) line(x, 0, x, L);
    for (let z = 0; z <= L + 1e-6; z += st) line(0, z, W, z);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    G.aux.add(
      new THREE.LineSegments(
        gg,
        new THREE.LineBasicMaterial({ color: TC['--scene-grid'], transparent: true, opacity: 0.7 }),
      ),
    );
  }
  // occluder quads from screens
  buildOccluders();
}
