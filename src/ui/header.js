// The top bar (plan name, units, Show mode, brightness unit, Save / load, Reset, examples) and loading a plan.
import { loadContent } from '../scene/content.js';
import { MODELFILE, RAWMODEL, loadModelData, rebuildModel } from '../scene/model.js';
import { newProjector, withDefaults } from '../state/plan.js';
import { preset } from '../state/presets.js';
import { idbGet, loadUnits, mergeLib, save, saveUnits } from '../state/storage.js';
import { S, setMODELMSG } from '../state/live.js';
import { setCam } from './camera.js';
import { $, el, openModal, touch } from './dom.js';
import { help } from './help.js';
import { dirty } from './loop.js';
import { render } from './panel.js';
import { markExample, openFiles, openShare, replacePlan, undo } from './plans.js';
import { openWizard } from './wizard.js';
/* runs where this section ran before, in start-up order (called from main.js) */
export function initHeader() {
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') e.target.hidden = true;
  });
  $('#wizBtn').addEventListener('click', () => openWizard());
  $('#keysBtn').addEventListener('click', openKeys);
  if (touch()) $('#keysBtn').textContent = 'Touch controls';
  $('#viewMode').after(help('heat'));
  $('#lumUnit').after(help('nits'));
  $('#fileBtn').addEventListener('click', openFiles);
  $('#shareBtn').addEventListener('click', openShare);
  $('#undoBtn').addEventListener('click', () => undo(-1));
  $('#redoBtn').addEventListener('click', () => undo(1));
  $('#resetBtn').addEventListener('click', () =>
    replacePlan(() => preset('basic'), 'Started again from the basic gallery'),
  );
  $('#presetSel').addEventListener('change', (e) => {
    const v = e.target.value,
      name = e.target.selectedOptions[0].textContent;
    if (!v) return;
    replacePlan(() => preset(v), `Loaded “${name}”`);
    markExample();
    e.target.value = '';
  });
  $('#sceneName').addEventListener('input', (e) => {
    S.name = e.target.value;
    save();
  });
  document.querySelectorAll('#unitsSeg button').forEach((b) =>
    b.addEventListener('click', () => {
      S.units = b.dataset.v;
      saveUnits(S.units);
      syncHeader();
      save();
      render();
    }),
  );
  $('#viewMode').addEventListener('change', (e) => setView(e.target.value));
  document.querySelectorAll('#dispSeg button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.v)));
  $('#lumUnit').addEventListener('change', (e) => {
    S.lumUnit = e.target.value;
    dirty.color = true;
    save();
    render();
  });
}
const controlsTable = (rows) =>
  el('table', 'keys', rows.map(([a, k]) => `<tr><th scope="row">${a}</th><td>${k}</td></tr>`).join(''));
/* the README's table of controls, for the More menu */
const CONTROLS = [
  ['Look around', 'Drag empty space'],
  ['Slide the view', 'Shift + drag, or drag with the right button'],
  ['Zoom', 'Scroll, or pinch'],
  ['See everything', 'Show all, or Shift + Z'],
  ['Change something', 'Click it. Drag to move it'],
  ['Move two things together', 'Click one, then Shift + click the other'],
  ['Let go of the selection', 'Click empty space'],
  ['Move the camera', 'W A S D, and Q or E for down or up'],
  ['Undo, redo', 'Ctrl or Command + Z, and with Shift to redo'],
  ['Cancel a drag or a tool', 'Escape'],
];
const FINGERS = [
  ['Look around', 'Drag with one finger'],
  ['Slide the view', 'Drag with two fingers'],
  ['Zoom', 'Pinch'],
  ['See everything', 'Show all'],
  ['Change something', 'Tap it. Drag to move it'],
  ['Let go of the selection', 'Tap empty space'],
];
function openKeys() {
  if (touch()) {
    openModal('Touch controls', (b) => b.append(controlsTable(FINGERS)));
    return;
  }
  openModal('Mouse and keyboard', (b) =>
    b.append(
      controlsTable(CONTROLS),
      el(
        'p',
        'note',
        'It works like SketchUp: O, H and Z switch to Orbit, Pan and Zoom, and Space goes back to Select.',
      ),
    ),
  );
}
export function setView(v) {
  S.view = v;
  $('#viewMode').value = v;
  document
    .querySelectorAll('#dispSeg button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false'));
  dirty.compute = true;
  save();
}
export function syncHeader() {
  $('#dimBtn').setAttribute('aria-pressed', S.dist !== 'off' ? 'true' : 'false');
  $('#sceneName').value = S.name;
  document
    .querySelectorAll('#unitsSeg button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.units ? 'true' : 'false'));
  $('#viewMode').value = S.view;
  document
    .querySelectorAll('#dispSeg button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.view ? 'true' : 'false'));
  $('#lumUnit').value = S.lumUnit;
  $('#beamBtn').setAttribute('aria-pressed', S.beams ? 'true' : 'false');
}
/* keepCam: the view stays where it is (undo, when the venue hasn't changed) */
export function afterLoad(keepCam) {
  S.units = loadUnits();
  setTimeout(loadContent, 0);
  mergeLib(S.lib);
  withDefaults(S);
  restoreModel();
  S.people.forEach((h) => {
    if (h.yaw == null) h.yaw = 0;
  });
  S.projectors.forEach((p) => {
    const d = newProjector();
    for (const k in d) if (p[k] === undefined) p[k] = d[k];
  });
  S.screens.forEach((s) => {
    if (typeof s.convex === 'string') s.convex = s.convex === 'true';
  });
  syncHeader();
  dirty.surf = dirty.objs = dirty.compute = true;
  if (keepCam !== true) setCam('orbit');
  save();
  render();
}
export function restoreModel() {
  if (S.mode !== 'model' || !S.model.name) return;
  if (MODELFILE && MODELFILE.name === S.model.name && RAWMODEL) {
    rebuildModel();
    return;
  }
  idbGet()
    .then((v) => {
      if (v && v.name === S.model.name) {
        loadModelData(v.name, v.ext, v.data, false);
      } else {
        setMODELMSG(`Import ${S.model.name} again to see the model on this device.`);
        render();
      }
    })
    .catch(() => {
      setMODELMSG('This browser blocked storage. Import the model file again.');
      render();
    });
}
