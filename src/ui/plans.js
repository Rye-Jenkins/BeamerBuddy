// Undo and redo, keeping and opening plans, and links that let someone else look at one.
import { readPlan, sharedPlan } from '../core/share.js';
import { downloadBlob } from '../export/zip.js';
import { S, VIEWONLY, setS, setVIEWONLY } from '../state/live.js';
import { baseState, freshState } from '../state/plan.js';
import { dropPlan, keepPlan, keptPlans, load, markWizardSeen, saveLib, saveNow } from '../state/storage.js';
import { canRedo, canUndo, noteChange, onHistory, resetHistory, snap, stepHistory } from '../state/undo.js';
import { $, copyText, el, esc, openModal, toast } from './dom.js';
import { afterLoad, setView } from './header.js';
import { typing } from './loop.js';
import { btn } from './panel.js';

const LIVE = 'https://on-a-scale-of-1-to-10.github.io/BeamerBuddy/';
const MAX_PLAN = 8e6; // characters of plan text a link may unpack to

/* runs last at start-up (called from main.js) */
export function initPlans() {
  onHistory(() => {
    $('#undoBtn').disabled = !canUndo();
    $('#redoBtn').disabled = !canRedo();
  });
  window.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || typing(e) || !$('#modal').hidden || !$('#sheet').hidden) return;
    const k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    e.preventDefault();
    undo(k === 'y' || e.shiftKey ? 1 : -1);
  });
  /* phones often close a page without pagehide, once it is out of sight */
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => document.hidden && saveNow());
  window.addEventListener('hashchange', () => linkedPlan() && location.reload());
}
export function undo(dir) {
  if (VIEWONLY) return;
  if (!stepHistory(dir, (moved) => afterLoad(!moved))) toast(dir < 0 ? 'Nothing to undo.' : 'Nothing to redo.');
}
/* the example on screen as it came: not worth keeping until someone changes it */
let example = null;
export const markExample = () => (example = snap());
/* keep the plan on screen before something replaces it. Says whether there was anything to keep */
export function keepMine() {
  noteChange();
  if (snap() === example) return false;
  keepPlan(S, true).catch(() => {});
  return true;
}
/* put another plan on screen. The one it replaces is kept (Save and open lists it) and one Undo away */
export function replacePlan(make, said) {
  keepMine();
  const { view, lumUnit } = S;
  make();
  Object.assign(S, { view, lumUnit });
  $('#modal').hidden = true;
  afterLoad();
  noteChange();
  toast(said, ['Undo', () => undo(-1)]);
}
const adopt = (plan) => {
  setS(Object.assign(baseState(), plan));
};
const fileName = () => (S.name || 'plan').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'plan';

/* ---------- Save and open ---------- */
export function openFiles() {
  openModal('Save and open', (b) => {
    b.append(
      el(
        'p',
        'note',
        'Your plan saves itself in this browser as you work. Keep a copy here before trying something different, or download a file to back it up or move it to another computer.',
      ),
    );
    const r = el('div', 'row');
    r.append(
      btn(
        'Download plan file',
        () => {
          downloadBlob(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }), fileName() + '.json');
          toast('Plan file downloaded.');
        },
        'btn pri',
      ),
      btn(
        'Keep a copy in this browser',
        () =>
          keepPlan(S).then(
            () => list(),
            () => toast('This browser blocked storage. Download the plan file instead.'),
          ),
        'btn',
      ),
      btn('New empty room', () => replacePlan(newRoom, 'Started an empty room'), 'btn'),
    );
    b.append(r);
    const fi = el('input');
    fi.type = 'file';
    fi.accept = '.json,application/json';
    fi.id = 'f-plan-file';
    fi.addEventListener(
      'change',
      async () => fi.files[0] && openText(await fi.files[0].text(), 'That file isn’t a BeamerBuddy plan.'),
    );
    const fl = el('label', 'fld');
    fl.append(el('span', '', 'Open a plan file'), fi);
    b.append(fl);
    if (S.projectors.some((p) => p.img) || S.mode === 'model')
      b.append(
        el(
          'p',
          'note',
          'Artwork and imported venue models stay in this browser and aren’t in the file. Keep those files too, and choose them again on the other computer.',
        ),
      );
    const kept = el('div', 'list');
    b.append(el('h4', 'subhead', 'Kept in this browser'), kept);
    const list = async () => {
      const all = await keptPlans().catch(() => []);
      kept.replaceChildren(
        ...all.map((p) => {
          const row = el('div', 'item keptrow'),
            d = new Date(p.at).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            });
          const open = btn('Open', () => openText(p.json, 'That plan can’t be read.'));
          open.setAttribute('aria-label', 'Open ' + p.name);
          const x = btn('Delete', () => dropPlan(p.id).then(list), 'btn sm danger');
          x.setAttribute('aria-label', 'Delete the kept copy of ' + p.name);
          row.append(
            el(
              'div',
              '',
              `<div class="nm">${esc(p.name)}</div><div class="sub">${p.auto ? 'Kept automatically' : 'Kept'} ${esc(d)}</div>`,
            ),
            open,
            x,
          );
          return row;
        }),
      );
      if (!all.length)
        kept.append(
          el('p', 'note', 'Nothing yet. When an example or a file replaces your plan, it is kept here for you.'),
        );
    };
    list();
    const code = el('details', 'fold');
    code.append(el('summary', '', 'Plan code (to copy and paste as text)'));
    const ta = el('textarea');
    ta.id = 'f-plan-json';
    ta.setAttribute('aria-label', 'Plan code');
    ta.value = JSON.stringify(S, null, 1);
    const r2 = el('div', 'row');
    r2.append(
      btn('Copy plan code', () => copyText(ta.value)),
      btn('Load from text above', () =>
        openText(ta.value, 'That text isn’t a valid plan. Paste the full plan code, starting with {'),
      ),
    );
    code.append(ta, r2);
    b.append(code);
  });
}
function newRoom() {
  setS(freshState());
  S.name = 'New gallery';
}
function openText(text, err) {
  const o = readPlan(text);
  if (!o) toast(err);
  else replacePlan(() => adopt(o), `Opened “${o.name || 'Untitled plan'}”`);
}

/* ---------- links: the plan itself, packed into the part of the address that is never sent to a server ---------- */
async function pipe(bytes, stream, max = Infinity) {
  const rd = new Blob([bytes]).stream().pipeThrough(stream).getReader(),
    out = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    if ((n += value.length) > max) throw new Error('too big');
    out.push(value);
  }
  return new Uint8Array(await new Blob(out).arrayBuffer());
}
async function pack(o) {
  const z = await pipe(JSON.stringify(o), new CompressionStream('deflate-raw'));
  let s = '';
  for (const c of z) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unpack(t) {
  const z = Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(await pipe(z, new DecompressionStream('deflate-raw'), MAX_PLAN));
}
export const linkedPlan = () => (location.hash.match(/^#plan=([\w-]+)$/) || [])[1];
export async function openShare() {
  if (S.mode === 'model') {
    openModal('Share a link', (b) =>
      b.append(
        el(
          'p',
          '',
          'This plan uses an imported venue model, which is too big for a link. Send the plan file (Save and open) together with the model file, or send the Proposal sheet as a PDF.',
        ),
      ),
    );
    return;
  }
  let url;
  try {
    const base = /^https?:$/.test(location.protocol) ? location.href.split('#')[0] : LIVE;
    url = `${base}#plan=${await pack(sharedPlan(S))}`;
  } catch (e) {
    toast('This browser can’t make a link. Download the plan file instead.');
    return;
  }
  openModal('Share a link', (b) => {
    b.append(el('p', '', 'Anyone with this link can look around the plan in their browser. They can’t change yours.'));
    const i = el('input');
    i.type = 'text';
    i.readOnly = true;
    i.value = url;
    i.id = 'f-share-url';
    i.setAttribute('aria-label', 'Link to this plan');
    i.addEventListener('focus', () => i.select());
    const r = el('div', 'row sharerow');
    r.append(
      i,
      btn('Copy link', () => copyText(url), 'btn pri'),
    );
    b.append(
      r,
      el(
        'p',
        'note',
        'The link holds the plan as it is now; make a new one after changes. It leaves out artwork, costs, notes and saved options. To show the artwork, send the Proposal sheet as a PDF.',
      ),
    );
    if (url.length > 8000)
      b.append(
        el(
          'p',
          'note',
          'This plan makes a long link, and some email and chat apps cut those short. If it fails, send the plan file.',
        ),
      );
  });
}
export async function openLinkedPlan(packed) {
  let o = null;
  try {
    o = readPlan(await unpack(packed));
    if (o) {
      adopt(o);
      S.sel = null;
      afterLoad();
    }
  } catch (e) {
    o = null;
  }
  if (!o) {
    history.replaceState(null, '', location.pathname + location.search);
    setVIEWONLY(false);
    adopt(load() || freshState());
    afterLoad();
    resetHistory();
    toast('That link is incomplete or damaged. Ask for it again, or for the plan file.');
    return;
  }
  document.body.classList.add('viewonly');
  $('#sceneName').readOnly = true;
  const bar = $('#viewBar');
  bar.hidden = false;
  bar.append(
    el('span', '', `You’re looking at <b>${esc(S.name || 'a plan')}</b>. Nothing you do here changes it.`),
    btn('Walk around in it', () => $('#camSeg [data-v="person"]').click(), 'btn sm pri'),
    btn('Make my own copy', ownCopy),
  );
  setView(S.view);
}
/* the viewer's own plan, if there is one, is kept before the copy takes its place */
async function ownCopy() {
  const mine = load();
  if (mine) {
    try {
      await keepPlan(mine, true);
    } catch (e) {
      toast('This browser blocked storage, so a copy can’t be saved here.');
      return;
    }
  }
  history.replaceState(null, '', location.pathname + location.search);
  setVIEWONLY(false);
  document.body.classList.remove('viewonly');
  $('#sceneName').readOnly = false;
  $('#viewBar').hidden = true;
  markWizardSeen();
  saveLib();
  afterLoad();
  resetHistory();
  toast(
    mine ? 'This copy is yours to change. Your earlier plan is in Save and open.' : 'This copy is yours to change.',
  );
}
