// The install sheet: a printable drawing and measurements for whoever hangs the projectors.
import { stats } from '../../scene/compute.js';
import { V, chordHOf, chordOf, lensPos, roomPts, screenWorld, siteDims } from '../../scene/geometry.js';
import { fmtLen } from '../../state/bound.js';
import { S } from '../../state/live.js';
import { dimsFor, floorY } from '../dimensions.js';
import { $, el, esc, openModal } from '../dom.js';
import { MOUNTS, mountOf, projCenter } from '../mounting.js';
import { pctS } from '../readouts.js';
import { venueText } from './options.js';
import { showSheet } from './proposal.js';
import { projWarnings } from './report.js';

/* runs in start-up order (called from main.js) */
export function initInstall() {
  $('#installBtn').addEventListener('click', openInstall);
}
export function openInstall() {
  if (S.projectors.length) showSheet(installHTML());
  else
    openModal('Install sheet', (b) =>
      b.append(el('p', '', 'Add a projector first: this sheet shows where each one goes.')),
    );
}
const f1 = (n) => n.toFixed(1);
const text = (x, y, t, a = 'middle', c = '') =>
  `<text x="${f1(x)}" y="${f1(y)}" text-anchor="${a}" class="${c}">${esc(t)}</text>`;
const line = (a, b, c) => `<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" class="${c}"/>`;
const svg = (w, h, body, label) =>
  `<svg class="in-draw" viewBox="0 0 ${f1(w)} ${f1(h)}" role="img" aria-label="${esc(label)}">${body}</svg>`;

/* the floor plan to scale: walls, screens, projectors and where each points; front wall at the top */
function planSVG() {
  const { W, L } = siteDims(),
    k = Math.min(620 / W, 560 / L),
    pad = 34,
    at = (x, z) => [pad + x * k, pad + z * k],
    pts = roomPts() || [
      [0, 0],
      [W, 0],
      [W, L],
      [0, L],
    ];
  let b = `<polygon points="${pts.map(([x, z]) => at(x, z).map(f1).join(',')).join(' ')}" class="wall"/>`;
  b += text(pad + (W * k) / 2, pad - 12, `Front · ${fmtLen(W)}`);
  b += `<g transform="translate(${pad - 12} ${f1(pad + (L * k) / 2)}) rotate(-90)">${text(0, 0, fmtLen(L))}</g>`;
  S.screens.forEach((s) => {
    /* its outline from above: a line when upright, a shape when it lies on the floor */
    const top = [];
    for (let i = 0; i <= 12; i++) top.push(screenWorld(s, i / 12, 0).p);
    for (let i = 12; i >= 0; i--) top.push(screenWorld(s, i / 12, 1).p);
    b += `<polygon points="${top.map((p) => at(p.x, p.z).map(f1).join(',')).join(' ')}" class="scr"/>`;
    const c = screenWorld(s, 0.5, 0.5).p,
      [x, y] = at(c.x, c.z);
    b += text(x, y + 16, s.name);
  });
  /* the name sits beside its dot; where lenses crowd together, on the side away from the others */
  const nameAt = (p, o, a) => {
    const near = S.projectors
      .filter((q) => q !== p)
      .map(lensPos)
      .filter((l) => Math.hypot(l.x - o.x, l.z - o.z) * k < 44);
    const dx = near.reduce((n, l) => n + o.x - l.x, 0),
      dz = near.reduce((n, l) => n + o.z - l.z, 0),
      far = Math.hypot(dx, dz);
    return far > 0.01
      ? text(a[0] + (dx / far) * 22, a[1] + (dz / far) * 22 + 4, p.name, 'middle', 'b')
      : text(a[0] + 10, a[1] + 16, p.name, 'start', 'b');
  };
  S.projectors.forEach((p) => {
    const st = stats.proj[p.id],
      o = lensPos(p),
      a = at(o.x, o.z);
    if (st && st.q && st.dist) {
      const { f, r, Wc, cx } = st.q,
        end = (u) => {
          const e = o
            .clone()
            .addScaledVector(f, st.dist)
            .addScaledVector(r, (cx + u * Wc) * st.dist);
          return at(e.x, e.z);
        };
      b += line(a, end(-0.5), 'beam') + line(a, end(0.5), 'beam');
    }
    b += line(a, at(0, o.z), 'dim') + line(a, at(o.x, 0), 'dim');
    b += `<circle cx="${f1(a[0])}" cy="${f1(a[1])}" r="6" class="proj"/>` + nameAt(p, o, a);
  });
  return svg(W * k + pad * 2, L * k + pad * 2, b, 'Floor plan with the position of each projector and screen');
}
/* one projector from the side: lens height, distance and the top and bottom of its image */
function sideSVG(p, s) {
  const o = lensPos(p),
    mid = screenWorld(s, 0.5, 0.5).p,
    lo = screenWorld(s, 0.5, 0).p,
    hi = screenWorld(s, 0.5, 1).p,
    run = Math.hypot(o.x - mid.x, o.z - mid.z),
    dir = V(o.x - mid.x, 0, o.z - mid.z).multiplyScalar(run ? 1 / run : 0),
    y0 = Math.min(floorY(o.x, o.z), floorY(mid.x, mid.z)),
    top = Math.max(o.y, hi.y, lo.y) - y0,
    along = (q) => (q.x - mid.x) * dir.x + (q.z - mid.z) * dir.z,
    back = Math.min(along(lo), along(hi), 0),
    k = Math.min(520 / Math.max(run - back, 0.5), 190 / Math.max(top, 0.5)),
    L = 70,
    at = (d, y) => [L + (d - back) * k, 22 + (top - (y - y0)) * k],
    lens = at(run, o.y),
    floor = at(run, floorY(o.x, o.z)),
    a = at(along(lo), lo.y),
    b = at(along(hi), hi.y);
  let g = line(at(back - 20 / k, y0), at(run + 40 / k, y0), 'wall');
  g += line(a, b, 'scr') + line(lens, a, 'beam') + line(lens, b, 'beam') + line(lens, floor, 'dim');
  g += `<circle cx="${f1(lens[0])}" cy="${f1(lens[1])}" r="6" class="proj"/>`;
  g += text(lens[0] + 10, (lens[1] + floor[1]) / 2 + 4, fmtLen(o.y - floorY(o.x, o.z)), 'start');
  if (s.tilt === 0)
    g += text(b[0] - 8, b[1] + 4, fmtLen(hi.y - y0), 'end') + text(a[0] - 8, a[1] + 4, fmtLen(lo.y - y0), 'end');
  g += text((at(0, 0)[0] + lens[0]) / 2, at(0, y0)[1] + 18, `${fmtLen(run)} along the floor`);
  return svg(at(run, 0)[0] + 90, 22 + top * k + 28, g, `Side view of ${p.name}`);
}
function projHTML(p) {
  const st = stats.proj[p.id];
  if (!st || !st.q) return '';
  const q = st.q,
    s = (st.tgt && st.tgt.kind === 'screen' && st.tgt.ref) || S.screens.find((x) => x.id === p.target),
    row = (a, b) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`,
    turn = (v, neg, pos) => (Math.abs(v) < 0.05 ? 'none' : `${Math.abs(v).toFixed(1)}° ${v < 0 ? neg : pos}`);
  const bad = projWarnings(p);
  return `<section class="in-proj"><h2>${esc(p.name)}</h2>
${s ? sideSVG(p, s) : ''}
<div class="sh-tbl"><table><tbody>
${row('Projector', `${esc(q.m.mfr === 'Other' ? '' : q.m.mfr)} ${esc(q.m.name)}`)}
${row('Lens', `${esc(q.lens.custom ? p.cLensName || 'Custom lens' : q.lens.name)}, set to a throw ratio of <b>${q.tr.toFixed(2)}:1</b>`)}
${row('Mounting', esc(MOUNTS.find((m) => m[0] === mountOf(p))[1]))}
${row('Lens height above the floor', `<b>${fmtLen(lensPos(p).y - floorY(p.x, p.z))}</b>`)}
${dimsFor({ id: p.id, pos: projCenter(p) }, true)
  .filter((d) => d.k !== 'y')
  .map((d) => row(esc(d.row[0]) + ' (projector body, centre)', d.row[1]))
  .join('')}
${row('Lens to the image, straight line', `<b>${st.dist ? fmtLen(st.dist) : '—'}</b>`)}
${row('Picture size there', st.dist ? `${fmtLen(q.Wc * st.dist)} × ${fmtLen(q.Hc * st.dist)}` : '—')}
${s ? row('Falls on', `${esc(s.name)}, ${fmtLen(chordOf(s))} × ${fmtLen(chordHOf(s))}`) : ''}
${row('Tilt', turn(p.pitch, 'down', 'up'))}
${row('Lens shift', `${pctS(p.shiftV)} up or down, ${pctS(p.shiftH)} sideways`)}
${row('Light output', `${p.out}%`)}
${p.ks ? row('Keystone correction', 'on') : ''}
${p.blend ? row('Edge blending', 'on: fade this picture where it overlaps its neighbour') : ''}
</tbody></table></div>
${bad.length ? `<ul class="sh-warn">${bad.map((w) => `<li class="${w.lvl}">${esc(w.t)}</li>`).join('')}</ul>` : ''}</section>`;
}
function installHTML() {
  const date = new Date().toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
  return `<div class="sh-bar"><b>Install sheet</b><span>Print it, or choose “Save as PDF” in the print dialog.</span><span class="sp"></span><button class="btn pri" type="button" data-sh="print">Print / save PDF</button><button class="btn" type="button" data-sh="close">Close</button></div>
<article class="sh-page">
<header class="sh-head"><div><div class="sh-kicker">Install sheet</div><h1>${esc(S.name || 'Untitled plan')}</h1><div class="sh-meta">${date} · ${esc(venueText())}</div></div></header>
<figure>${planSVG()}<figcaption>Floor plan, to scale. Dots mark the lens; dashed lines run to the left and front edges of the space.</figcaption></figure>
${S.projectors
  .filter((p) => p.on !== false)
  .map(projHTML)
  .join('')}
<footer class="sh-foot">Planning estimates made with BeamerBuddy. Measure the room and check each distance with the manufacturer’s lens calculator before drilling or hanging anything. This sheet doesn’t cover rigging, load or electrical safety.</footer>
</article>`;
}
