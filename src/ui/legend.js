// The colour legend under the 3D view for the current Show mode.
import { NITS_PER_FL } from '../core/units.js';
import { CMAX, IMG_ACCEPT, OVC, hasVideo, playing, setContent, setPlaying } from '../scene/content.js';
import { ramp, scaleRange, tFor } from '../scene/look.js';
import { lumUnitLabel } from '../state/bound.js';
import { CEXPN, S, VIEWONLY } from '../state/live.js';
import { $, el } from './dom.js';
import { help } from './help.js';
import { btn } from './panel.js';
/* ============================== LEGEND ============================== */
export function drawLegend() {
  const lg = $('#legend'),
    /* drawn again while its button is in use: the new one takes the focus */
    held = lg.contains(document.activeElement) && document.activeElement.id;
  lg.innerHTML = '';
  if (S.view === 'lum') {
    const [a, b] = scaleRange();
    const lt = el('div', 'lbl', S.lumUnit === 'lux' ? 'Light on the surface (lux)' : `Brightness (${lumUnitLabel()})`);
    lt.append(' ', help('heat'));
    lg.append(lt);
    const c = el('canvas');
    c.width = 260;
    c.height = 12;
    const x = c.getContext('2d');
    for (let i = 0; i < 260; i++) {
      const cc = ramp(i / 259);
      x.fillStyle = `rgb(${cc.map((v) => (v * 255) | 0)})`;
      x.fillRect(i, 0, 1, 12);
    }
    lg.append(c);
    const tk = el('div', 'ticks');
    const vals = S.lumUnit === 'lux' ? [3, 10, 30, 100, 300, 1000, 3000] : [1, 3, 10, 30, 100, 300, 1000];
    vals.forEach((v) => {
      const s = el('span');
      s.style.left = tFor(v) * 100 + '%';
      s.textContent = S.lumUnit === 'fl' ? (v / NITS_PER_FL).toFixed(v < 10 ? 1 : 0) : v;
      tk.append(s);
    });
    if (S.lumUnit !== 'lux') {
      const s = el('span');
      s.style.left = tFor(S.target) * 100 + '%';
      s.style.top = '-17px';
      s.style.color = 'var(--accent)';
      s.textContent = '▼';
      s.title = 'Target';
      tk.append(s);
    }
    lg.append(tk);
  } else if (S.view === 'overlap') {
    lg.append(el('div', 'lbl', 'Projectors overlapping'));
    const w = el('div', 'swatches');
    [1, 2, 3, 4].forEach((n) => {
      const s = el('span');
      const i = el('i');
      i.style.background = `rgb(${OVC[n].map((v) => (v * 255) | 0)})`;
      s.append(i, n === 4 ? '4+' : String(n) + (n === 2 ? ' (blend)' : ''));
      w.append(s);
    });
    lg.append(w);
  } else if (S.view === 'edges') {
    lg.append(el('div', 'lbl', 'Edge of each picture · deeper colour where two overlap'));
    const w = el('div', 'swatches');
    S.projectors
      .filter((p) => p.on)
      .forEach((p) => {
        const s = el('span');
        const i = el('i');
        i.style.background = p.color;
        s.append(i, p.name);
        w.append(s);
      });
    lg.append(w);
  } else if (S.view === 'content') {
    lg.append(
      el(
        'div',
        'lbl',
        `Artwork · white is ${Math.round(CEXPN || S.target)} nits${CEXPN > S.target + 0.5 ? ' (aiming for ' + S.target + ')' : ''}` +
          (S.projectors.filter((p) => p.on).length > CMAX ? ` · first ${CMAX} projectors shown` : ''),
      ),
    );
    if (!S.projectors.some((p) => p.img)) {
      lg.append(el('div', 'note', 'Projectors without artwork show plain white.'));
      if (S.projectors.length && !VIEWONLY) lg.append(btn('Add artwork', pickArtwork, 'btn sm pri'));
    }
    if (hasVideo()) {
      const b = btn(playing ? 'Pause video' : 'Play video', () => setPlaying(!playing));
      b.id = 'playBtn';
      lg.append(b);
    }
  } else if (S.view === 'source') {
    lg.append(el('div', 'lbl', 'Brightest projector on each point'));
    const w = el('div', 'swatches');
    S.projectors.forEach((p) => {
      const s = el('span');
      const i = el('i');
      i.style.background = p.color;
      s.append(i, p.name);
      w.append(s);
    });
    lg.append(w);
  } else {
    lg.append(el('div', 'lbl', 'Realistic glow, with the room light'));
  }
  const sh = el('div', 'note');
  sh.style.marginTop = '4px';
  sh.textContent = `Dark patches are shadows of ${S.furniture ? 'people and furniture' : 'people'}`;
  lg.append(sh);
  if (held) document.getElementById(held)?.focus();
}
/* straight to a file for the selected projector, or the first one */
function pickArtwork() {
  const sel = S.sel && S.sel.kind === 'proj' && S.projectors.find((p) => p.id === S.sel.id),
    p = sel || S.projectors[0],
    f = el('input');
  f.type = 'file';
  f.accept = IMG_ACCEPT;
  f.addEventListener('change', () => f.files[0] && setContent(p, f.files[0]));
  f.click();
}
