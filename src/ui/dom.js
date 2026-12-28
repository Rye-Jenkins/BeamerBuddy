// Small DOM helpers: $, el, esc, toast, copy-to-clipboard, and the modal dialog.
import { view } from '../scene/three.js';
import { btn } from './panel.js';
/* the hint under the 3D view while nothing else is going on; empty once someone has put it away */
const HINT = say('Drag to look around · scroll to zoom · click a projector or screen to change it');
export let VIEW_HINT = HINT;
export function touch() {
  return matchMedia('(pointer: coarse)').matches;
}
/* an instruction as someone using a finger needs it: tap for click, and without the parts about keys. more: said to
   them only */
export function say(t, more = '') {
  if (!touch()) return t;
  return (
    t
      .split(' · ')
      .filter((s) => !/\b(Shift|Alt|Esc|Enter|Backspace|WASD)\b|double-click/.test(s))
      .join(' · ')
      .replace('scroll to zoom', 'pinch to zoom')
      .replace(' (keys below)', '')
      .replace(/\b([Cc])lick/g, (_, c) => (c === 'C' ? 'Tap' : 'tap')) + more
  );
}
export function initDom() {
  const h = $('#hint'),
    x = $('#hintX'),
    m = $('#modal');
  try {
    if (localStorage.getItem('throwline:hintSeen') === '1') {
      VIEW_HINT = '';
      $('#view').classList.add('seen');
    }
  } catch (e) {}
  h.textContent = VIEW_HINT;
  document
    .querySelectorAll('#dimnote, .ghelp dt')
    .forEach((x) => touch() && !x.children.length && (x.textContent = say(x.textContent)));
  const sync = () => (x.hidden = h.textContent !== HINT);
  new MutationObserver(sync).observe(h, { childList: true, characterData: true, subtree: true });
  sync();
  x.addEventListener('click', () => {
    VIEW_HINT = '';
    h.textContent = '';
    $('#view').classList.add('seen');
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
    else focusBack(back);
  }).observe(m, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || m.hidden || !$('.helppop').hidden) return;
    e.stopImmediatePropagation();
    m.hidden = true;
  });
}
/* back to where focus was before a dialog or sheet; a button inside a menu that has closed gives it to the menu's own */
export function focusBack(e) {
  if (!e || !e.isConnected) return;
  const shut = e.closest('details:not([open])');
  (shut ? $('summary', shut) : e).focus();
}
/* redraw what is inside root without losing the keyboard's place: focus goes to the same field or button in the new
   content, or to rest when it is gone */
export function keepFocus(root, draw, rest) {
  const list = () => [...root.querySelectorAll('button, input, select, textarea, summary, a[href]')],
    was = root.contains(document.activeElement) ? document.activeElement : null,
    at = list().indexOf(was),
    text = was && was.textContent;
  draw();
  if (!was || was.isConnected) return;
  const same = list()[at],
    to = was.id ? document.getElementById(was.id) : same && !same.id && same.textContent === text ? same : null;
  (to || rest()).focus({ preventScroll: true });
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
/* a short message at the foot of the page (above an open dialog), read out by screen readers; act = [label, fn] adds a button and keeps it up longer */
export function toast(t, act) {
  const d = el('div', 'chip toast');
  $('#toasts').replaceChildren(d);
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
/* name: the title, or [title, step] for a dialog of several pages. The same page drawn again while open (each choice in Start
   here) keeps its focus and its place */
export function openModal(name, fill) {
  const [title, step = ''] = [name].flat(),
    m = $('#modal'),
    old = m.hidden ? null : $('.box', m),
    again = old && old._page === title + step;
  const b = el('div', 'box');
  b.tabIndex = -1;
  b.setAttribute('role', 'dialog');
  b.setAttribute('aria-modal', 'true');
  b.setAttribute('aria-label', step ? `${title}, ${step}` : title);
  b._page = title + step;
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
  const top = again ? old.scrollTop : 0;
  if (again)
    keepFocus(
      m,
      () => m.replaceChildren(b),
      () => b,
    );
  else m.replaceChildren(b);
  b.scrollTop = top;
  m.hidden = false;
  if (old && !again) b.focus();
}
