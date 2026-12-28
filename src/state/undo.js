// Undo and redo for the live plan. save() notes each change; display settings and saved options are not steps.
import { makeHistory } from '../core/history.js';
import { baseState } from './plan.js';
import { S, setS } from './live.js';

/* what stays as it is on screen when a step is undone */
const KEEP = [
  'options',
  'activeOpt',
  'lib',
  'sel',
  'view',
  'units',
  'lumUnit',
  'beams',
  'dist',
  'currency',
  'proposal',
  'wizard',
];
const hist = makeHistory();
let tell = () => {};
export const onHistory = (fn) => (tell = fn);
export const snap = () => {
  const o = { ...S };
  KEEP.forEach((k) => delete o[k]);
  return JSON.stringify(o);
};
export function resetHistory() {
  hist.reset(snap());
  tell();
}
export function noteChange() {
  if (hist.record(snap())) tell();
}
export const canUndo = () => hist.canUndo();
export const canRedo = () => hist.canRedo();
/* put a step back; apply(venueChanged) then loads the plan into the scene. False when there is nothing to undo */
export function stepHistory(dir, apply) {
  noteChange();
  const j = dir < 0 ? hist.undo() : hist.redo();
  if (!j) return false;
  const venue = () => JSON.stringify([S.mode, S.room, S.site, S.th, S.model]);
  const was = venue(),
    keep = Object.fromEntries(KEEP.filter((k) => k in S).map((k) => [k, S[k]]));
  setS(Object.assign(baseState(), JSON.parse(j), keep));
  const id = S.sel && S.sel.id;
  if (id && !j.includes(`"id":"${id}"`)) S.sel = null;
  apply(venue() !== was);
  hist.settle(snap());
  tell();
  return true;
}
