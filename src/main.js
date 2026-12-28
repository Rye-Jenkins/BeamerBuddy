/* BeamerBuddy app entry. Bundled by scripts/build.mjs into one index.html. */
import { initCollada } from './export/collada.js';
import { initZip } from './export/zip.js';
import { PJ, compute, stats } from './scene/compute.js';
import { initContent, loadContent } from './scene/content.js';
import { initLook } from './scene/look.js';
import { loadModelData } from './scene/model.js';
import { buildObjects } from './scene/objects.js';
import { buildSurfaces } from './scene/surfaces.js';
import { initThree, resize } from './scene/three.js';
import { baseState, freshState, withDefaults } from './state/plan.js';
import { preset } from './state/presets.js';
import { load, loadLib, loadTab, loadUnits, mergeLib, sweepArtwork, wizardSeen } from './state/storage.js';
import { resetHistory } from './state/undo.js';
import { LIB, S, draft, setS, setTabValue, setVIEWONLY, surfaces, tab } from './state/live.js';
import { initCamera, setCam } from './ui/camera.js';
import { initCard } from './ui/card.js';
import { initDom } from './ui/dom.js';
import { initDimensions } from './ui/dimensions.js';
import { initGuides } from './ui/guides.js';
import { initHandles } from './ui/handles.js';
import { afterLoad, initHeader, restoreModel, setView, syncHeader } from './ui/header.js';
import { initHelp } from './ui/help.js';
import { dirty, initLoop, loop } from './ui/loop.js';
import { initNavigate } from './ui/navigate.js';
import { initMeasure } from './ui/measure.js';
import { initRoomDraw } from './ui/roomdraw.js';
import { initPanel, render, setTab } from './ui/panel.js';
import { initCrowds } from './ui/panels/crowds.js';
import { initOptionsPanel, saveOption } from './ui/panels/options.js';
import { initPlans, linkedPlan, markExample, openLinkedPlan } from './ui/plans.js';
import { closeSheet, initProposal, openSheet } from './ui/panels/proposal.js';
import { initInstall } from './ui/panels/install.js';
import { initWalk } from './ui/walk.js';
import { initWizard, openWizard } from './ui/wizard.js';
import { loadFigures } from './scene/figures.js';

/* Start-up. Each init*() sets up one part of the page (DOM listeners, three.js objects). They run in the order the
   original single-file app ran them, which some of them depend on: keep it. */
initDom(); // the dialog's focus and the view's hint
initThree(); // renderer, scene, cameras, touch controls
initContent(); // content-preview textures and uniforms (before the look: its materials use them)
initLook(); // shared venue materials
initPanel(); // side panel and tabs
initCrowds();
initOptionsPanel();
initProposal();
initInstall();
initCamera(); // picking, dragging, view toolbar
initNavigate(); // orbit, pan and zoom (after the camera: a press on an object is its)
initCard(); // the settings card beside the selected object (after the renderer: Escape focuses its canvas)
initHandles(); // the aim dot over the 3D view
initDimensions();
initGuides();
initMeasure();
initRoomDraw();
initLoop(); // keyboard walking
initWalk(); // the Walk view
initZip();
initCollada(); // Export to SketchUp button
initHelp(); // the ? pop-up
initWizard();
initHeader(); // top bar: Save and open, examples, units, Show mode
initPlans(); // undo keys and buttons

/* ============================== BOOT ============================== */
loadLib();
const link = linkedPlan(); // the address holds a shared plan: look at it, and leave this browser's own plan alone
if (link) setVIEWONLY(true);
setS(load());
const freshVisit = !S;
if (S) {
  mergeLib(S.lib);
  withDefaults(S);
  restoreModel();
} else {
  preset('gallery');
}
S.units = loadUnits();
{
  const t = loadTab();
  if (t) setTabValue(t);
}
resize();
syncHeader();
buildSurfaces();
buildObjects();
compute();
loadContent();
setCam('orbit');
setTab(tab);
dirty.surf = dirty.objs = false;
dirty.compute = false;
resetHistory();
if (freshVisit) markExample();
loop();
sweepArtwork().catch(() => {});
loadFigures().then(
  () => (dirty.objs = true),
  (e) => console.warn('Audience figures did not load; using simple shapes.', e),
);
if (link) openLinkedPlan(link);
else if (freshVisit && !wizardSeen()) openWizard();
