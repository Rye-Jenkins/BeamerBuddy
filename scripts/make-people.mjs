// Makes the audience figures the app bundles in src/scene/people: faceless mannequins in simple clothes, 8 people in
// 4 poses, each with a full version and a light one for people further off. Run from the repo root: node scripts/make-people.mjs
// Each part is a rounded solid described by a distance function (negative inside), then turned into triangles.
import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

/* ---------- vectors and solids ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / len(a));
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));

const ball = (c, r) => (p) => len(sub(p, c)) - r;
/* egg with half-sizes r, turned so its long axis follows `up` */
function egg(c, r, up = [0, 1, 0]) {
  const y = unit(up),
    x = unit(cross(y, [0, 0, 1])),
    z = cross(x, y);
  return (p) => {
    const d = sub(p, c),
      q = [dot(d, x), dot(d, y), dot(d, z)];
    const a = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]),
      b = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2);
    return b < 1e-9 ? -Math.min(...r) : (a * (a - 1)) / b;
  };
}
/* tapered limb from a (radius ra) to b (radius rb), optional bulge in the middle */
const limb = (a, b, ra, rb, bulge = 0) => {
  const ab = sub(b, a),
    l2 = dot(ab, ab);
  return (p) => {
    const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
    return len(sub(p, add(a, mul(ab, t)))) - (ra + (rb - ra) * t + bulge * Math.sin(Math.PI * Math.sqrt(t)));
  };
};
const blend = (k, fs) => (p) => {
  let d = fs[0](p);
  for (let i = 1; i < fs.length; i++) {
    const e = fs[i](p),
      h = Math.max(k - Math.abs(d - e), 0) / k;
    d = Math.min(d, e) - (h * h * k) / 4;
  }
  return d;
};
const grow = (f, r) => (p) => f(p) - r;
const cut =
  (f, ...gs) =>
  (p) =>
    Math.max(f(p), ...gs.map((g) => g(p)));
/* keeps the side of the plane that n points away from */
const below = (c, n) => {
  const u = unit(n);
  return (p) => dot(sub(p, c), u);
};
const FLOOR = below([0, 0, 0], [0, -1, 0]);

/* ---------- turning a solid into triangles (surface nets) ---------- */
function mesh(f, lo, hi, h) {
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / h) + 1),
    at = (x, y, z) => x + n[0] * (y + n[1] * z);
  const v = new Float32Array(n[0] * n[1] * n[2]);
  for (let z = 0; z < n[2]; z++)
    for (let y = 0; y < n[1]; y++)
      for (let x = 0; x < n[0]; x++) v[at(x, y, z)] = f([lo[0] + x * h, lo[1] + y * h, lo[2] + z * h]);
  const id = new Int32Array(v.length).fill(-1),
    P = [],
    I = [];
  for (let z = 0; z < n[2] - 1; z++)
    for (let y = 0; y < n[1] - 1; y++)
      for (let x = 0; x < n[0] - 1; x++) {
        const s = [0, 0, 0];
        let k = 0;
        for (let a = 0; a < 3; a++)
          for (let e = 0; e < 4; e++) {
            const o = [0, 0, 0];
            o[(a + 1) % 3] = e & 1;
            o[(a + 2) % 3] = e >> 1;
            const q = [...o];
            q[a] = 1;
            const A = v[at(x + o[0], y + o[1], z + o[2])],
              B = v[at(x + q[0], y + q[1], z + q[2])];
            if (A < 0 === B < 0) continue;
            o[a] = A / (A - B);
            s[0] += o[0];
            s[1] += o[1];
            s[2] += o[2];
            k++;
          }
        if (!k) continue;
        id[at(x, y, z)] = P.length / 3;
        P.push(lo[0] + (x + s[0] / k) * h, lo[1] + (y + s[1] / k) * h, lo[2] + (z + s[2] / k) * h);
      }
  for (let z = 1; z < n[2] - 1; z++)
    for (let y = 1; y < n[1] - 1; y++)
      for (let x = 1; x < n[0] - 1; x++)
        for (let a = 0; a < 3; a++) {
          const d = [0, 0, 0];
          d[a] = 1;
          const A = v[at(x, y, z)],
            B = v[at(x + d[0], y + d[1], z + d[2])];
          if (A < 0 === B < 0) continue;
          const u = [0, 0, 0],
            w = [0, 0, 0];
          u[(a + 1) % 3] = 1;
          w[(a + 2) % 3] = 1;
          const q = [
            id[at(x, y, z)],
            id[at(x - u[0], y - u[1], z - u[2])],
            id[at(x - u[0] - w[0], y - u[1] - w[1], z - u[2] - w[2])],
            id[at(x - w[0], y - w[1], z - w[2])],
          ];
          if (A < 0) I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          else I.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        }
  return { pos: new Float32Array(P), idx: new Uint32Array(I) };
}

/* ---------- people: small differences in build, and what they wear ---------- */
const PEOPLE = {
  f_young_b: {
    sh: 0.93,
    hip: 1.05,
    girth: 0.93,
    top: '8c3b4a',
    legs: '2f3442',
    skin: 'd9b08c',
    hair: '2a211e',
    cut: 'bun',
    sleeve: 0.45,
  },
  f_young_h: {
    sh: 0.94,
    hip: 1.04,
    girth: 0.97,
    top: 'd9a441',
    legs: '39506b',
    skin: '8d5f43',
    hair: '1d1817',
    cut: 'long',
    sleeve: 1.9,
  },
  f_mid_d: {
    sh: 0.96,
    hip: 1.1,
    girth: 1.08,
    top: '5b7f7a',
    legs: '3a3a40',
    skin: 'c98f6b',
    hair: '4a3426',
    cut: 'long',
    sleeve: 1.4,
  },
  f_old_f: {
    sh: 0.93,
    hip: 1.08,
    girth: 1.06,
    top: '6b6796',
    legs: '4b4a52',
    skin: 'e3bfa3',
    hair: 'cfcbc6',
    cut: 'bun',
    sleeve: 1.9,
  },
  m_young_a: {
    sh: 1.05,
    hip: 0.98,
    girth: 0.98,
    top: '3d5a80',
    legs: '4a4a4a',
    skin: '6b4430',
    hair: '191414',
    cut: 'short',
    sleeve: 0.55,
  },
  m_mid_c: {
    sh: 1.08,
    hip: 1.0,
    girth: 1.1,
    top: '4f6d4a',
    legs: '2f3a4d',
    skin: 'dcab8c',
    hair: '4a3426',
    cut: 'short',
    sleeve: 1.9,
  },
  m_old_e: {
    sh: 1.03,
    hip: 1.02,
    girth: 1.14,
    top: '8a7a66',
    legs: '3c3f45',
    skin: 'c99a78',
    hair: 'b9b5af',
    cut: 'short',
    sleeve: 1.9,
  },
  m_tall_g: {
    sh: 1.07,
    hip: 0.96,
    girth: 0.92,
    top: 'b5533c',
    legs: '2b2f38',
    skin: 'a87552',
    hair: '2a211e',
    cut: 'short',
    sleeve: 0.6,
  },
};

/* ---------- poses: joint positions in metres, for a 1.75 m person facing +z ---------- */
/* s is the side: 1 or -1. y is the height of the hips. */
const POSES = {
  stand_idle: {
    y: 0.9,
    hipZ: 0,
    lean: 0,
    leg: (s) => ({ knee: [s * 0.1, 0.49, 0.015], ankle: [s * 0.11, 0.08, -0.025], toe: [s * 0.145, 0.03, 0.15] }),
    arm: (s) => ({ elbow: [s * 0.25, 1.13, -0.035], wrist: [s * 0.265, 0.885, 0.035], tip: [s * 0.255, 0.735, 0.075] }),
  },
  stand_arms_up: {
    y: 0.9,
    hipZ: 0,
    lean: 0,
    leg: (s) => ({ knee: [s * 0.1, 0.49, 0.015], ankle: [s * 0.11, 0.08, -0.025], toe: [s * 0.145, 0.03, 0.15] }),
    arm: (s) => ({ elbow: [s * 0.315, 1.66, 0.03], wrist: [s * 0.285, 1.915, 0.05], tip: [s * 0.265, 2.075, 0.04] }),
  },
  sit_chair: {
    y: 0.53,
    hipZ: -0.13,
    lean: 0.05,
    leg: (s) => ({ knee: [s * 0.115, 0.5, 0.29], ankle: [s * 0.12, 0.08, 0.27], toe: [s * 0.145, 0.03, 0.445] }),
    arm: (s) => ({ elbow: [s * 0.255, 0.77, -0.06], wrist: [s * 0.155, 0.645, 0.14], tip: [s * 0.115, 0.6, 0.275] }),
  },
  sit_floor: {
    y: 0.115,
    hipZ: -0.13,
    lean: 0.06,
    leg: (s) => ({
      knee: [s * 0.33, 0.15, 0.17],
      ankle: [s * -0.05, 0.06, s > 0 ? 0.36 : 0.235],
      toe: [s * -0.2, 0.045, s > 0 ? 0.37 : 0.26],
    }),
    arm: (s) => ({ elbow: [s * 0.275, 0.36, -0.03], wrist: [s * 0.275, 0.265, 0.17], tip: [s * 0.29, 0.215, 0.285] }),
  },
};

function skeleton(pose, who) {
  const P = POSES[pose],
    W = PEOPLE[who];
  // a point on the spine: up from the hips, x sideways, z forward of the spine line
  const spine = (up, z = 0, x = 0) => [x, P.y + up, P.hipZ + z + P.lean * Math.min(1, up / 0.5)];
  const side = (s) => {
    const shoulder = spine(pose === 'stand_arms_up' ? 0.535 : 0.505, -0.012, s * 0.172 * W.sh);
    const out = (p) => [p[0] + s * 0.172 * (W.sh - 1), p[1], p[2]];
    const a = P.arm(s),
      l = P.leg(s);
    return {
      s,
      shoulder,
      elbow: out(a.elbow),
      wrist: out(a.wrist),
      tip: out(a.tip),
      hip: spine(0, 0, s * 0.088 * W.hip),
      ...l,
    };
  };
  return { P, W, spine, sides: [side(1), side(-1)], g: W.girth };
}

/* ---------- body parts ---------- */
function parts({ W, spine, sides, g }) {
  const arm = (j, a, b) =>
    limb(j[a], j[b], ...(a === 'shoulder' ? [0.05 * g, 0.038 * g, 0.004] : [0.037 * g, 0.025, 0.005]));
  const hand = (j) => {
    const dir = unit(sub(j.tip, j.wrist)),
      palm = add(j.wrist, mul(dir, 0.055));
    // hands hang and rest with the thumb forward or inward
    const thumb = Math.abs(dir[1]) > 0.8 ? [0, 0, 1] : [-j.s, 0, 0];
    const thin = unit(cross(dir, thumb));
    const flat = (c, r) => (p) => {
      const d = sub(p, c);
      return egg([0, 0, 0], r, [0, 1, 0])([dot(d, thumb), dot(d, dir), dot(d, thin)]);
    };
    return blend(0.02, [
      flat(palm, [0.04, 0.06, 0.02]),
      flat(add(j.wrist, mul(dir, 0.115)), [0.033, 0.055, 0.014]),
      limb(add(palm, mul(thumb, 0.022)), add(add(palm, mul(thumb, 0.05)), mul(dir, 0.045)), 0.012, 0.009),
    ]);
  };
  const thigh = (j) => limb(j.hip, j.knee, 0.083 * g, 0.054 * g, 0.004);
  const shin = (j) => limb(j.knee, j.ankle, 0.052 * g, 0.033, 0.009);
  const foot = (j) =>
    blend(0.03, [
      limb(add(j.ankle, [0, -0.035, -0.012]), j.toe, 0.042, 0.034),
      limb(j.ankle, lerp(j.ankle, j.toe, 0.5), 0.036, 0.03),
    ]);
  const torso = [
    egg(spine(0.385), [0.152 * W.sh * g ** 0.5, 0.19, 0.112 * g]),
    limb(spine(0.5, -0.012, -0.115 * W.sh), spine(0.5, -0.012, 0.115 * W.sh), 0.056, 0.056),
    egg(spine(0.19, 0.005), [0.128 * g, 0.16, 0.093 * g]),
    egg(spine(0.035), [0.158 * W.hip, 0.115, 0.108 * g]),
    ...sides.map((j) => ball(spine(0, -0.035, j.s * 0.07 * W.hip), 0.088 * W.hip)),
  ];
  const neck = limb(spine(0.5, -0.015), spine(0.66, 0.012), 0.056, 0.049);
  const c = spine(0.735, 0.022);
  const head = [egg(c, [0.074, 0.115, 0.093]), egg(add(c, [0, -0.05, 0.022]), [0.054, 0.072, 0.066])];
  return { arm, hand, thigh, shin, foot, torso, neck, head, c };
}

/* ---------- the figure: [colour, solid] pairs; every pair becomes one closed shape ---------- */
const smoothBody = (sk) => {
  const b = parts(sk);
  const body = blend(0.05, [...b.torso, b.neck]);
  // arms and legs join the body softly but never melt into each other
  const limbs = sk.sides.flatMap((j) => [
    blend(0.02, [b.arm(j, 'shoulder', 'elbow'), b.arm(j, 'elbow', 'wrist'), b.hand(j)]),
    blend(0.025, [b.thigh(j), b.shin(j), b.foot(j)]),
  ]);
  const all = blend(0.025, [body, blend(0.03, b.head)]);
  return cut((p) => {
    const d = all(p);
    let m = d;
    for (const l of limbs) {
      const e = l(p),
        h = Math.max(0.035 - Math.abs(d - e), 0) / 0.035;
      m = Math.min(m, Math.min(d, e) - (h * h * 0.035) / 4);
    }
    return m;
  }, FLOOR);
};

// Clothes are solids a fixed thickness outside the body, so skin cannot show through
function dressed(sk) {
  const b = parts(sk),
    { W, spine, sides } = sk;
  const sleeves = sides.map((j) => {
    const upper = W.sleeve < 1,
      end = upper ? lerp(j.shoulder, j.elbow, W.sleeve) : lerp(j.elbow, j.wrist, W.sleeve - 1),
      dir = upper ? sub(j.elbow, j.shoulder) : sub(j.wrist, j.elbow);
    const up = b.arm(j, 'shoulder', 'elbow');
    return upper
      ? cut(grow(up, 0.015), below(end, dir))
      : blend(0.02, [grow(up, 0.014), cut(grow(b.arm(j, 'elbow', 'wrist'), 0.011), below(end, dir))]);
  });
  const collar = below(spine(0.548, -0.01), [0, 1, -0.25]);
  // standing, the shirt hangs over the tops of the thighs too, so the trousers never push through above the hem
  const standing = sk.P.y > 0.8,
    hem = below(spine(0.015), [0, -1, 0]);
  const under = standing ? [...b.torso, ...sides.map(b.thigh)] : b.torso;
  const top = cut(grow(blend(0.05, under), 0.02), hem, collar);
  const shirt = blend(0.03, [top, ...sleeves]);
  const legs = sides.map((j) =>
    blend(0.03, [
      grow(b.thigh(j), 0.012),
      cut(grow(b.shin(j), 0.014), below(lerp(j.knee, j.ankle, 0.93), sub(j.ankle, j.knee))),
    ]),
  );
  const seat = cut(grow(blend(0.05, b.torso), 0.009), below(spine(0.09), [0, 1, 0]));
  const trousers = cut((p) => Math.min(...legs.map((l) => blend(0.03, [seat, l])(p))), FLOOR);
  const shoes = (p) => Math.min(...sides.map((j) => b.foot(j)(p) - 0.006));
  // hair: a shell over the skull, open at the face
  const scalp = grow(egg(b.c, [0.074, 0.115, 0.093]), 0.012);
  const shell = cut(scalp, below(add(b.c, [0, 0.03, 0.03]), [0, -0.62, 0.78]));
  const hair = { short: [shell], bun: [shell, ball(add(b.c, [0, 0.055, -0.115]), 0.04)] }[W.cut] || [
    shell,
    egg(add(b.c, [0, -0.085, -0.055]), [0.078, 0.125, 0.045]),
  ];
  const cloth = [shirt, trousers, shoes];
  const bulge = (p) => standing && hem(p) < -0.005 && shirt(p) > -0.002;
  return [
    [W.skin, smoothBody(sk), cloth],
    [W.top, shirt],
    [W.legs, trousers, null, bulge],
    ['2b2826', cut(shoes, FLOOR)],
    [W.hair, blend(0.03, hair)],
  ];
}

/* near and far detail: how far the surface may move when triangles are removed (m) */
const LEVELS = [
  { suffix: '', err: 0.0011 },
  { suffix: '__far', err: 0.005 },
];
const CELL = 0.012;

function shapes(pose, who) {
  return dressed(skeleton(pose, who)).map(([colour, f, over, bad]) => {
    // find the part's box on a coarse grid first, then mesh it finely
    const lo = [9, 9, 9],
      hi = [-9, -9, -9];
    for (let x = -0.7; x <= 0.7; x += 0.04)
      for (let y = -0.06; y <= 2.2; y += 0.04)
        for (let z = -0.5; z <= 0.7; z += 0.04)
          if (f([x, y, z]) < 0.05)
            [x, y, z].forEach((c, i) => ((lo[i] = Math.min(lo[i], c - 0.05)), (hi[i] = Math.max(hi[i], c + 0.05))));
    const size = Math.min(...hi.map((h, i) => h - lo[i]));
    const m = mesh(f, lo, hi, size < 0.25 ? CELL * 0.7 : CELL);
    for (let i = 0; bad && i < m.pos.length; i += 3)
      if (bad([m.pos[i], m.pos[i + 1], m.pos[i + 2]]))
        throw new Error(`${who} ${pose}: trousers show through the shirt`);
    if (over) {
      // skin well inside the clothes is never seen: leave it out
      const deep = [];
      for (let i = 0; i < m.pos.length; i += 3)
        deep.push(m.pos[i + 1] < 0.03 || over.some((c) => c([m.pos[i], m.pos[i + 1], m.pos[i + 2]]) < -0.003));
      m.idx = m.idx.filter((_, i) => {
        const t = i - (i % 3);
        return !(deep[m.idx[t]] && deep[m.idx[t + 1]] && deep[m.idx[t + 2]]);
      });
    }
    return { colour, ...m };
  });
}

async function save(pose, who, list, { suffix, err }) {
  const doc = new Document().setLogger(new Logger(Logger.Verbosity.WARN)),
    buf = doc.createBuffer(),
    scene = doc.createScene();
  let tris = 0;
  for (const { colour, pos, idx } of list) {
    const [ix] = MeshoptSimplifier.simplify(idx, pos, 3, 0, err, ['ErrorAbsolute']);
    const [map, count] = MeshoptSimplifier.compactMesh(ix); // rewrites ix to the kept points
    const P = new Float32Array(count * 3);
    map.forEach((to, from) => to !== 0xffffffff && P.set(pos.subarray(from * 3, from * 3 + 3), to * 3));
    tris += ix.length / 3;
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(P).setBuffer(buf))
      .setIndices(doc.createAccessor().setArray(ix).setBuffer(buf))
      .setMaterial(doc.createMaterial('flat_' + colour));
    scene.addChild(doc.createNode().setMesh(doc.createMesh('part').addPrimitive(prim)));
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`src/scene/people/${who}__${pose}${suffix}.glb`, doc);
  return tris;
}

const n = [0, 0];
for (const who of Object.keys(PEOPLE))
  for (const pose of Object.keys(POSES)) {
    const list = shapes(pose, who);
    for (const [i, l] of LEVELS.entries()) n[i] += await save(pose, who, list, l);
  }
console.log('triangles per figure: near', Math.round(n[0] / 32), 'far', Math.round(n[1] / 32));
