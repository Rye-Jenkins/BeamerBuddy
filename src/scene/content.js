// Content preview: each projector's artwork image projected onto every surface. Images stay in this browser.
import { FACES, NEUTRAL, faceClass, faceShade, hexRGB, toned } from '../core/colour.js';
import { D2R, PI } from '../core/units.js';
import { PJ } from './compute.js';
import { V } from './geometry.js';
import { CMAT, CONTENT_BASE, VMAT, applyLook, isDark, isVenueSurf, ramp, tFor } from './look.js';
import { MODELGEO } from './model.js';
import { TC, renderer } from './three.js';
import { uid } from '../state/plan.js';
import { idbGet, idbPut } from '../state/storage.js';
import { CSLOT, S, surfaces, tab } from '../state/live.js';
import { toast } from '../ui/dom.js';
import { setView } from '../ui/header.js';
import { drawLegend } from '../ui/legend.js';
import { dirty } from '../ui/loop.js';
import { changed, render } from '../ui/panel.js';
export let WHITE, CUNI;
/* runs where this section ran before, in start-up order (called from main.js) */
export function initContent() {
  WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  WHITE.needsUpdate = true;
  CUNI = {
    EXP: { value: 1 },
    T: { value: Array(CMAX).fill(WHITE) },
    PL: { value: [] },
    PR: { value: [] },
    PU: { value: [] },
    PF: { value: [] },
    PG: { value: [] },
    PA: { value: [] },
    PH: { value: [] },
    PC: { value: [] },
  };
  for (let k = 0; k < CMAX; k++) {
    ['PL', 'PR', 'PU', 'PF'].forEach((n) => CUNI[n].value.push(V(0, 0, 1)));
    CUNI.PH.value.push(new THREE.Matrix3());
    CUNI.PC.value.push(new THREE.Vector2(0, 1));
    CUNI.PG.value.push(new THREE.Vector4(0, 0, 1, 1));
    CUNI.PA.value.push(new THREE.Vector4(1, 1, 1, 0));
  }
}
/* ---------- content preview: one JPG per projector, projected onto every surface ---------- */
/* compute() gives each surface vertex the light it receives from up to CMAX projectors (cw0 / cw1, as a fraction of the target
   luminance, zero where blocked; EXP rescales so the brightest screen's average shows as white); the fragment shader projects each picture through its projector's frustum so it stays sharp */
export const CMAX = 8,
  IMGS = {};
/* per-slot projector frustum; the picture is fitted inside the content area without stretching, and turned for ceiling hangs */
export function contentUniforms() {
  CSLOT.forEach((k, j) => {
    const q = PJ[k],
      im = q.p.img,
      ci = im && IMGS[im.key];
    CUNI.PL.value[j].copy(q.L);
    CUNI.PR.value[j].copy(q.r);
    CUNI.PU.value[j].copy(q.u);
    CUNI.PF.value[j].copy(q.f);
    CUNI.PG.value[j].set(q.cx, q.cy, q.Wc, q.Hc);
    if (q.H) CUNI.PH.value[j].set(...q.H);
    else CUNI.PH.value[j].identity();
    /* side-by-side projectors each show their own stretch of one picture: part = [where it starts, how much], 0 to 1 */
    const [from, share] = (ci && im.part) || [0, 1];
    CUNI.PC.value[j].set(from, share);
    const ia = ci ? (ci.w * share) / ci.h : q.Wc / q.Hc,
      ca = q.Wc / q.Hc;
    CUNI.T.value[j] = ci ? ci.tex : WHITE;
    CUNI.PA.value[j].set(ia > ca ? 1 : ca / ia, ia > ca ? ia / ca : 1, Math.cos(q.p.roll * D2R) < 0 ? -1 : 1, 0);
  });
}
export function contentAttrs(sf) {
  const g = sf.mesh.geometry;
  for (const [n, a] of [
    ['cw0', sf.W0],
    ['cw1', sf.W1],
  ]) {
    const at = g.attributes[n];
    if (sf.dup && sf.dup.length) {
      /* the points drawn twice, for two colours, take their sample's light */
      const all = at || new THREE.BufferAttribute(new Float32Array((sf.N + sf.dup.length) * 4), 4);
      all.array.set(a);
      sf.dup.forEach((j, k) => all.array.set(a.subarray(j * 4, j * 4 + 4), (sf.N + k) * 4));
      all.needsUpdate = true;
      if (!at) g.setAttribute(n, all);
    } else if (at && at.array === a) at.needsUpdate = true;
    else g.setAttribute(n, new THREE.BufferAttribute(a, 4));
  }
}
export const IMG_ACCEPT =
  'video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm,.m4v,image/*,.jpg,.jpeg,.png,.webp,.gif,.avif,.bmp';
export async function readImg(file) {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(file.name))
    throw new Error('not an image');
  const bmp = await createImageBitmap(file);
  const cv = fitCanvas(bmp, 2048, '#000');
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9));
  return { cv, blob };
}
export function fitCanvas(src, max, bg) {
  const sc = Math.min(1, max / Math.max(src.width, src.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(src.width * sc));
  cv.height = Math.max(1, Math.round(src.height * sc));
  const x = cv.getContext('2d');
  if (bg) {
    x.fillStyle = bg;
    x.fillRect(0, 0, cv.width, cv.height);
  }
  x.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}
export function imgEntry(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return { tex: t, w: cv.width, h: cv.height, thumb: fitCanvas(cv, 240).toDataURL('image/jpeg', 0.8) };
}
/* a picture or video ready to show, and what the plan notes about it. Kept in this browser; throws when it can't be read */
export async function addArtwork(file) {
  const key = uid('img'),
    video = isVideo(file);
  let blob = file;
  if (video) IMGS[key] = await videoEntry(file);
  else {
    const r = await readImg(file);
    blob = r.blob;
    IMGS[key] = imgEntry(r.cv);
  }
  idbPut({ name: file.name, blob, at: Date.now() }, 'img:' + key).catch(() =>
    toast('This browser had no room to keep that file. It shows now, but choose it again next time.'),
  );
  const { w, h } = IMGS[key];
  return { key, name: file.name, w, h, ...(video ? { video: true } : {}) };
}
export const badArtwork = (file) =>
  isVideo(file)
    ? 'This browser can’t play that video. Export it as MP4 (H.264) and try again.'
    : 'Could not read that file. Choose a JPG, PNG or WebP picture, or an MP4 video.';
export async function setContent(p, file) {
  let im;
  try {
    im = await addArtwork(file);
  } catch (e) {
    toast(badArtwork(file));
    return;
  }
  /* projectors sharing one picture side by side change together, each keeping its own stretch of it */
  const old = p.img,
    all = old && old.part ? S.projectors.filter((q) => q.img && q.img.part && q.img.key === old.key) : [p];
  all.forEach((q) => (q.img = { ...im, ...(q.img && q.img.part ? { part: q.img.part } : {}) }));
  changed();
  if (S.view !== 'content') setView('content');
  render();
}
/* IMGS[key]: entry when loaded, null while loading, false when this browser doesn't have it */
export async function loadContent() {
  for (const p of S.projectors) {
    const im = p.img;
    if (!im || im.key in IMGS) continue;
    IMGS[im.key] = null;
    try {
      const v = await idbGet('img:' + im.key);
      if (!v) {
        IMGS[im.key] = false;
      } else {
        IMGS[im.key] = im.video ? await videoEntry(v.blob) : imgEntry(fitCanvas(await createImageBitmap(v.blob), 2048));
      }
    } catch (e) {
      IMGS[im.key] = false;
    }
    dirty.compute = true;
    if (tab === 'proj') render();
  }
}
/* ---------- video artwork: the file plays, silent and looping, wherever its picture lands ---------- */
const isVideo = (f) => /^video\//.test(f.type) || /\.(mp4|mov|webm|m4v)$/i.test(f.name);
/* playing: chosen by the person, or by their system's reduced-motion setting to start with */
export let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
export function setPlaying(on) {
  playing = on;
  syncVideos();
  drawLegend();
}
export const hasVideo = () => S.projectors.some((p) => p.img && IMGS[p.img.key] && IMGS[p.img.key].video);
/* only the videos on show run: those in this plan, in the Artwork view */
function syncVideos() {
  const used = new Set(S.view === 'content' && playing ? S.projectors.map((p) => p.img && p.img.key) : []);
  for (const [k, c] of Object.entries(IMGS)) {
    if (!c || !c.video) continue;
    if (used.has(k) && c.video.paused) {
      /* refused (Low Power Mode on an iPhone): offer Play video, as a press is allowed to start it */
      c.video.play().catch((e) => e.name === 'NotAllowedError' && playing && setPlaying(false));
    } else if (!used.has(k) && !c.video.paused) c.video.pause();
  }
}
async function videoEntry(blob) {
  const v = document.createElement('video');
  v.muted = v.loop = v.playsInline = true;
  v.preload = 'auto';
  v.src = URL.createObjectURL(blob);
  /* iPhones load no picture until a video is asked to play */
  v.play().catch(() => {});
  try {
    await new Promise((res, rej) => {
      v.onloadeddata = res;
      v.onerror = () => rej(new Error('video'));
      setTimeout(() => rej(new Error('video')), 20000);
    });
    if (!v.videoWidth) throw new Error('video');
  } catch (e) {
    URL.revokeObjectURL(v.src);
    throw e;
  }
  v.pause();
  /* so it can be drawn and measured like a picture */
  v.width = v.videoWidth;
  v.height = v.videoHeight;
  const t = new THREE.VideoTexture(v);
  return { tex: t, w: v.width, h: v.height, thumb: fitCanvas(v, 240).toDataURL('image/jpeg', 0.8), video: v };
}
export let PCOL = [];
const SCREEN = new THREE.Color(); // an unlit screen in the dark theme: white under the work light, like the walls
export const OVC = [null, [0.36, 0.52, 0.72], [0.95, 0.62, 0.2], [0.88, 0.28, 0.25], [0.75, 0.3, 0.8]];
/* the colour a venue surface is drawn in where no light lands: face is 0 wall, 1 floor, 2 ceiling; mat a model material.
   Where colours stand for figures the venue's own are faded, so an orange wall isn't taken for a bright one */
function venueColour(face, mat) {
  const L = S.look,
    one = hexRGB(L.col);
  const c =
    one ||
    (mat && hexRGB(L.mats[mat.name])) ||
    (L.col === 'own' && hexRGB(L[FACES[face]])) ||
    (mat && mat.c) ||
    NEUTRAL;
  return toned(c, +L.light, isDark(), ['lum', 'overlap', 'source'].includes(S.view) ? 0.45 : 0);
}
export function paint() {
  PCOL = S.projectors.map((p) => new THREE.Color(p.color));
  const slotCols = MODELGEO && MODELGEO.mats.flatMap((m) => FACES.map((_, f) => venueColour(f, m)));
  for (const sf of surfaces) {
    const base =
      sf.kind === 'screen'
        ? isDark()
          ? SCREEN.setRGB(...toned([1, 1, 1], +S.look.light, true))
          : TC['--screen-base']
        : sf.kind === 'riser' || sf.kind === 'stage'
          ? TC['--riser-base']
          : (sf.owner || '').startsWith('op:')
            ? TC['--prop']
            : null;
    const flat = base ? [base.r, base.g, base.b] : venueColour(faceClass(sf.N3[1]));
    const col = sf.col,
      clear = sf.mesh.geometry.attributes.clear,
      shade = S.look.shade && isVenueSurf(sf);
    const g = sf.gain / PI;
    for (let v = 0; v < col.length / 3; v++) {
      const i = v < sf.N ? v : sf.dup[v - sf.N],
        own = sf.slots ? slotCols[sf.slots[v]] : flat,
        k = shade ? faceShade(sf.N3[i * 3], sf.N3[i * 3 + 1], sf.N3[i * 3 + 2]) : 1,
        br = own[0] * k,
        bg = own[1] * k,
        bb = own[2] * k;
      let r = br,
        gg = bg,
        b = bb;
      const c = sf.cnt[i];
      if (S.view === 'lum') {
        if (c > 0) {
          const val = S.lumUnit === 'lux' ? sf.E[i] : sf.E[i] * g;
          const t = tFor(val);
          const cc = ramp(t);
          r = cc[0];
          gg = cc[1];
          b = cc[2];
        }
      } else if (S.view === 'real') {
        const Lv = sf.E[i] * g + S.ambient * g;
        const k = 1 - Math.exp(-Lv / 120);
        r = br * 0.35 + (1 - br * 0.35) * k;
        gg = bg * 0.35 + (1 - bg * 0.35) * k;
        b = bb * 0.35 + (0.97 - bb * 0.35) * k;
      } else if (S.view === 'overlap') {
        if (c > 0) {
          const o = OVC[Math.min(c, 4)];
          r = o[0];
          gg = o[1];
          b = o[2];
        }
      } else if (S.view === 'edges') {
        if (c > 0 && sf.src[i] >= 0) {
          const pc = PCOL[sf.src[i]];
          const k = c > 1 ? 0.5 : 0.26;
          r = br + (pc.r - br) * k;
          gg = bg + (pc.g - bg) * k;
          b = bb + (pc.b - bb) * k;
        }
      } else if (S.view === 'content') {
        r = br * CONTENT_BASE;
        gg = bg * CONTENT_BASE;
        b = bb * CONTENT_BASE;
      } else if (S.view === 'source') {
        if (c > 0 && sf.src[i] >= 0) {
          const pc = new THREE.Color(S.projectors[sf.src[i]].color);
          const k = c > 1 ? 1 : 0.8;
          r = pc.r * k;
          gg = pc.g * k;
          b = pc.b * k;
        }
      }
      if (sf.sh[i] && S.view !== 'real' && S.view !== 'content') {
        r = r * 0.55 + 0.0;
        gg = gg * 0.55;
        b = b * 0.55;
        if (c === 0) {
          r = br * 0.5;
          gg = bg * 0.5;
          b = bb * 0.5;
        }
      }
      col[v * 3] = r;
      col[v * 3 + 1] = gg;
      col[v * 3 + 2] = b;
      /* glass is solid where light lands, so its colour there still matches the scale */
      if (clear) clear.array[v] = c > 0 ? 0 : 1 - MODELGEO.mats[Math.floor(sf.slots[v] / 3)].a;
    }
    if (clear) clear.needsUpdate = true;
    sf.mesh.geometry.attributes.color.needsUpdate = true;
    const mesh = sf.mesh;
    if (!mesh.userData.mat0) mesh.userData.mat0 = mesh.material;
    const two = mesh.userData.mat0.side === THREE.DoubleSide,
      cv = S.view === 'content' && sf.W0;
    const vm = (n) => VMAT[(cv ? 'c' : '') + n];
    mesh.material = isVenueSurf(sf)
      ? sf.isModel
        ? [vm('double'), vm('front'), vm('glass')]
        : vm(two ? 'double' : 'front')
      : cv
        ? two
          ? CMAT.double
          : CMAT.front
        : mesh.userData.mat0;
  }
  applyLook();
  syncVideos();
  drawLegend();
}
