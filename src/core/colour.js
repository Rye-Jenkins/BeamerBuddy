// Colours the venue is drawn in: read from a model's materials, picked per face, and lit so shapes are easy to tell
// apart. Display only: nothing here feeds the brightness figures. Colours are [r, g, b], 0 to 1, as shown on screen.
import { clamp } from './units.js';
export const NEUTRAL = [0.9, 0.93, 0.97];
/* a face is one of these; a model's colour slot is its material's number × 3 + this */
export const FACES = ['walls', 'floor', 'ceil'];
export function hexRGB(h) {
  const m = /^#([0-9a-f]{6})$/i.exec(h);
  return m && [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
}
export const rgbHex = (c) =>
  '#' +
  c
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
/* average of a picture's RGBA pixels, clear parts left out; null when it is all clear */
export function averageColour(d) {
  const s = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    for (let c = 0; c < 3; c++) s[c] += (d[i + c] / 255) * d[i + 3];
    n += d[i + 3];
  }
  return n ? s.map((v) => v / n) : null;
}
/* what a loaded material looks like as one flat colour: { c, a }. c is null when the file doesn't say (OBJ keeps its
   colours in a separate .mtl, STL has none, a .dae's pictures are separate files); a is how solid it is */
export function materialColour(m, ext, avg) {
  const gltf = ext === 'glb' || ext === 'gltf';
  let c = null;
  if (m.color && (gltf || ext === 'dae') && (!m.map || avg)) {
    c = [m.color.r, m.color.g, m.color.b];
    /* glTF colours are linear light; the .dae ones are already as shown */
    if (gltf) c = c.map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
    if (avg) c = c.map((v, i) => v * avg[i]);
    /* the .dae reader's stand-in for a face with no material is bright pink */
    if (!gltf && !m.name && c[0] === 1 && c[1] === 0 && c[2] === 1) c = null;
  }
  let a = m.transparent ? m.opacity : 1;
  if (m.transmission) a = Math.min(a, 1 - 0.7 * m.transmission);
  /* a material saved as fully clear is an exporter's mistake more often than an invisible wall */
  return { c, a: a > 0.98 || a < 0.02 ? 1 : clamp(a, 0.15, 0.85) };
}
/* 0 wall, 1 floor, 2 ceiling, from how upright the face is (ny, the unit normal's Y) and where it sits in the model
   (t, 0 at the bottom to 1 at the top). SketchUp faces are often inside out, so near the bottom and top, and on
   slopes, the height decides; between them (balconies, mezzanines) the side it faces does */
export function faceClass(ny, t) {
  const u = Math.abs(ny);
  if (u < 0.5) return 0;
  if (u < 0.98) return t > 0.5 ? 2 : 1;
  if (t < 0.1) return 1;
  if (t > 0.9) return 2;
  return ny > 0 ? 1 : 2;
}
/* SketchUp exports a painted face twice, once for each side, in the same place. 1 for the triangles in such a pair,
   so each is drawn from its own side only and the two colours don't flicker through each other */
export function twinFaces(T) {
  const n = T.length / 9,
    out = new Uint8Array(n),
    seen = new Map();
  const nrm = (i) => {
    const [a, b, c, d, e, f, g, h, k] = T.subarray(i * 9, i * 9 + 9);
    return [
      (e - b) * (k - c) - (f - c) * (h - b),
      (f - c) * (g - a) - (d - a) * (k - c),
      (d - a) * (h - b) - (e - b) * (g - a),
    ];
  };
  for (let i = 0; i < n; i++) {
    const key = [0, 3, 6]
      .map((v) => [0, 1, 2].map((c) => Math.round(T[i * 9 + v + c] * 500)).join())
      .sort()
      .join('|');
    const j = seen.get(key);
    if (j === undefined) {
      seen.set(key, i);
      continue;
    }
    const p = nrm(i),
      q = nrm(j);
    if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0) out[i] = out[j] = 1;
  }
  return out;
}
/* gentle fixed light: floors brightest, then the walls across the room, then the walls along it */
export const faceShade = (x, y, z) => 0.62 + 0.38 * Math.abs(x * 0.3 + y * 0.8 + z * 0.52);
/* a surface colour under the work light (0 to 1). dark: the dark theme. mute: 0 to 1, how far to fade it to grey */
export function toned(c, light, dark, mute = 0) {
  const k = dark ? 0.25 + 0.6 * light : 0.6 + 0.5 * light,
    y = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return c.map((v) => Math.min(1, (0.18 + 0.82 * (v + (y - v) * mute)) * k));
}
/* the gain matte paint of this colour would have, when that is well away from the gain set; else null */
export function impliedGain(c, gain) {
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)),
    est = Math.max(0.05, Math.round((0.2126 * r + 0.7152 * g + 0.0722 * b) * 0.9 * 20) / 20);
  return Math.abs(est - gain) > 0.25 ? est : null;
}
