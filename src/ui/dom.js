// Small DOM helpers: $, el, esc, toast, copy-to-clipboard, and the modal dialog.
import { view } from '../scene/three.js';
import { btn } from './panel.js';
/* the hint under the 3D view while nothing else is going on; empty once someone has put it away */
const HINT = 'Drag to look around · scroll to zoom · click a projector or screen to change it';
export let VIEW_HINT = HINT;
export function initDom() {
  const h = $('#hint'),
    x = $('#hintX'),
    m = $('#modal');
  try {
    if (localStorage.getItem('throwline:hintSeen') === '1') {
      VIEW_HINT = '';
      view.classList.add('seen');
    }
  } catch (e) {}
  h.textContent = VIEW_HINT;
  const sync = () => (x.hidden = h.textContent !== HINT);
  new MutationObserver(sync).observe(h, { childList: true, characterData: true, subtree: true });
  sync();
  x.addEventListener('click', () => {
    VIEW_HINT = '';
    h.textContent = '';
    view.classList.add('seen');
    try {
      localStorage.setItem('throwline:hintSeen', '1');
    } catch (e) {}
  });
  /* a dialog holds the keyboard: the page behind is out of reach until it closes, then focus goes back */
  let back = null;
  new MutationObserver(() => {
    const open = !m.hidden,
      app = $('#app');
    if (open === app.inert) return;
    if (open) back = document.activeElement;
    app.inert = open;
    if (open) m.querySelector('.box').focus();
    else if (back && back.isConnected) back.focus();
  }).observe(m, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || m.hidden || !$('.helppop').hidden) return;
    e.stopImmediatePropagation();
    m.hidden = true;
  });
}
export const $ = (s, r = document) => r.querySelector(s);
export const el = (t, c, h) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (h != null) e.innerHTML = h;
  return e;
};
export const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* a short message over the 3D view; act = [label, fn] adds a button and keeps it up longer */
export function toast(t, act) {
  const d = el('div', 'chip toast');
  d.setAttribute('role', 'status');
  view.querySelectorAll('.toast').forEach((x) => x.remove());
  view.append(d);
  d.append(el('span', '', esc(t)));
  if (act)
    d.append(
      btn(act[0], () => {
        d.remove();
        act[1]();
      }),
    );
  setTimeout(() => d.remove(), act ? 9000 : 4200);
}
export function copyText(t) {
  const done = () => toast('Copied to clipboard');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(done, () => showText(t));
  } else showText(t);
}
export function showText(t) {
  openModal('Copy this text', (b) => {
    const ta = el('textarea');
    ta.value = t;
    ta.readOnly = true;
    b.append(ta);
    setTimeout(() => {
      ta.focus();
      ta.select();
    }, 50);
  });
}
export function openModal(title, fill) {
  const m = $('#modal');
  /* drawn again while open (each choice in Start here): focus stays on the same button */
  const list = () => [...m.querySelectorAll('button, input, select, textarea')],
    was = m.hidden ? null : list().find((x) => x === document.activeElement),
    at = was ? list().indexOf(was) : -1,
    text = was && was.textContent;
  m.innerHTML = '';
  const b = el('div', 'box');
  b.tabIndex = -1;
  b.setAttribute('role', 'dialog');
  b.setAttribute('aria-modal', 'true');
  b.setAttribute('aria-label', title);
  const h = el('div', 'row');
  h.style.justifyContent = 'space-between';
  const ht = el('h3', '', esc(title));
  ht.style.cssText = 'margin:0;font-family:var(--f-disp);letter-spacing:.06em;text-transform:uppercase';
  h.append(
    ht,
    btn('Close', () => {
      m.hidden = true;
    }),
  );
  b.append(h);
  fill(b);
  m.append(b);
  if (was) {
    const same = list()[at];
    (same && same.textContent === text ? same : b).focus();
  }
  m.hidden = false;
}
