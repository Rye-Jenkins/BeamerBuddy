// Everything kept in the browser between visits: the plan, My equipment, the open tab, whether the
// Start here wizard was seen, and imported model files. The keys are unchanged so old saved plans still load.
import * as lib from '../core/catalog/library.js';
import { S, LIB, VIEWONLY, setLIB } from './live.js';
import { baseState, uid } from './plan.js';
import { noteChange } from './undo.js';

/* imported model files, kept on this device (IndexedDB "throwline", store "files") */
function idb() {
  return new Promise((res, rej) => {
    try {
      const r = indexedDB.open('throwline', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) {
      rej(e);
    }
  });
}
export async function idbPut(v, key = 'model') {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction('files', 'readwrite');
    t.objectStore('files').put(v, key);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}
export async function idbGet(key = 'model') {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction('files', 'readonly');
    const r = t.objectStore('files').get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function idbDel(key) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction('files', 'readwrite');
    t.objectStore('files').delete(key);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}

async function idbKeys() {
  const db = await idb();
  return new Promise((res, rej) => {
    const r = db.transaction('files', 'readonly').objectStore('files').getAllKeys();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/* ---------- plans kept in this browser: [{ id, name, at, auto, json }], newest first ---------- */
export const keptPlans = async () => (await idbGet('plans')) || [];
/* auto: the copy made before an example, a file or Start here replaces the plan. Only the last five of those stay */
export async function keepPlan(plan, auto = false) {
  const all = await keptPlans(),
    json = JSON.stringify(plan);
  if (all.some((p) => p.json === json)) return;
  all.unshift({ id: uid('k'), name: plan.name || 'Untitled plan', at: Date.now(), auto, json });
  const old = all.filter((p) => p.auto).slice(5);
  await idbPut(
    all.filter((p) => !old.includes(p)),
    'plans',
  );
}
export async function dropPlan(id) {
  await idbPut(
    (await keptPlans()).filter((p) => p.id !== id),
    'plans',
  );
}
/* artwork is left in place when a projector is deleted, so Undo brings it back; what no plan has used for a week goes
   at start-up */
export async function sweepArtwork() {
  const text =
    JSON.stringify(S) +
    (await keptPlans()).map((p) => p.json).join('') +
    (localStorage.getItem('throwline:plan') || '');
  for (const k of await idbKeys()) {
    if (typeof k !== 'string' || !k.startsWith('img:') || text.includes(k.slice(4))) continue;
    const v = await idbGet(k);
    if (!v || !v.at || Date.now() - v.at > 7 * 864e5) await idbDel(k);
  }
}

/* the plan, saved 400 ms after the last change */
let saveT = null;
export function save() {
  if (VIEWONLY) return;
  S.lib = LIB;
  clearTimeout(saveT);
  saveT = setTimeout(saveNow, 400);
}
/* a change still waiting is saved at once: the page may be about to close. Nothing waiting, nothing written, so this tab
   can't put an old plan over another tab's */
export function saveNow() {
  if (saveT === null) return;
  clearTimeout(saveT);
  saveT = null;
  noteChange();
  try {
    localStorage.setItem('throwline:plan', JSON.stringify(S));
  } catch (e) {}
}
export function load() {
  try {
    const j = localStorage.getItem('throwline:plan');
    if (j) {
      const o = JSON.parse(j);
      if (o && o.projectors) {
        return Object.assign(baseState(), o);
      }
    }
  } catch (e) {}
  return null;
}

/* My equipment */
export function loadLib() {
  try {
    const j = localStorage.getItem('throwline:lib');
    if (j) {
      setLIB(lib.parseLib(j));
    }
  } catch (e) {}
}
export function saveLib() {
  if (VIEWONLY) return;
  try {
    localStorage.setItem('throwline:lib', JSON.stringify(LIB));
  } catch (e) {}
}
export function mergeLib(o) {
  if (!o) return 0;
  const n = lib.mergeLib(LIB, o);
  saveLib();
  return n;
}

/* metres or feet: remembered, and guessed from the browser's language the first time */
export function loadUnits() {
  try {
    const u = localStorage.getItem('throwline:units');
    if (u === 'm' || u === 'ft') return u;
  } catch (e) {}
  return /-(US|LR|MM)$/i.test(navigator.language) ? 'ft' : 'm';
}
export function saveUnits(u) {
  try {
    localStorage.setItem('throwline:units', u);
  } catch (e) {}
}

/* the open tab and the Start here wizard */
export function loadTab() {
  try {
    return localStorage.getItem('throwline:tab');
  } catch (e) {
    return null;
  }
}
export function saveTab(t) {
  try {
    localStorage.setItem('throwline:tab', t);
  } catch (e) {}
}
export function wizardSeen() {
  try {
    return localStorage.getItem('throwline:wizardSeen') === '1';
  } catch (e) {
    return false;
  }
}
export function markWizardSeen() {
  try {
    localStorage.setItem('throwline:wizardSeen', '1');
  } catch (e) {}
}
