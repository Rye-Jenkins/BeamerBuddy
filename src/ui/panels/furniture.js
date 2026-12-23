// People & stage → Gallery furniture: add benches, bean bags, plinths and so on, size and turn them, seat people on them.
import { FURN, seatOf, seatSpots, standsOn, toLocal, toPlan } from '../../core/furniture.js';

import { personLabel } from '../../scene/compute.js';
import { seatUnder, siteDims } from '../../scene/geometry.js';
import { fmtLen } from '../../state/bound.js';
import { groupOf, joinGroup } from '../../state/groups.js';
import { S } from '../../state/live.js';
import { newFurniture, newPerson, uid } from '../../state/plan.js';
import { $, el, esc, toast } from '../dom.js';
import { groupSec } from '../groups.js';
import { drawLegend } from '../legend.js';
import { btn, changed, fld, num, panel, render, sec, sel, select } from '../panel.js';
import { stageAnchor, stagePt } from './people.js';

const all = () => S.furniture || [];
const sizeText = (f) => `${fmtLen(f.w)} × ${fmtLen(f.d)}, ${fmtLen(f.h)} high`;
/* the plan's furniture in words, same kind and size together: "2 × Bench, 1.50 m × 0.45 m, 0.45 m high" */
export function furnitureLines() {
  const by = {};
  all().forEach((f) => {
    const t = `${FURN[f.kind].label}, ${sizeText(f)}`;
    by[t] = (by[t] || 0) + 1;
  });
  return Object.entries(by).map(([t, n]) => `${n} × ${t}`);
}
/* put f in the plan, along from anything already in that spot, and open its fields */
function add(f) {
  const { W, L } = siteDims();
  for (let i = 0; i < 40 && all().some((o) => standsOn(o, f.x, f.z) || standsOn(f, o.x, o.z)); i++) {
    const [x, z] = toPlan(f, f.w + 0.3, 0);
    if (x < 0 || x > W || z < 0 || z > L) break;
    f.x = +x.toFixed(3);
    f.z = +z.toFixed(3);
  }
  S.furniture = [...all(), f];
  S.sel = { kind: 'frn', id: f.id };
  changed('obj');
  drawLegend();
  render();
  const nm = $('#f-' + f.id + '-name');
  if (nm) nm.focus();
}
function addKind(kind) {
  const { W, L } = siteDims();
  /* a new piece starts 4 m in front of the first screen, facing it */
  const A = stageAnchor(),
    at = S.screens.length ? stagePt(A, 0, 4) : { x: W / 2, z: L / 2 },
    yaw = ((((A.yaw + 180) % 360) + 540) % 360) - 180;
  add(newFurniture(kind, { ...at, yaw: yaw === -180 ? 180 : yaw }));
}
const sitters = (f) => S.people.filter((h) => seatUnder(h) === f);
function seatSomeone(f) {
  const taken = sitters(f).map((h) => toLocal(f, h.x, h.z)[0]),
    spot = seatSpots(f).find((s) => taken.every((t) => Math.abs(t - s) > 0.3));
  if (spot == null) {
    toast(`${f.name} is full.`);
    return;
  }
  /* a chair sitter's hips are a little behind the middle of their figure */
  const [x, z] = toPlan(f, spot, Math.min(0.1, f.d / 4));
  /* on something low, like a bean bag, people sit as they would on the floor */
  const h = newPerson({
    type: seatOf(f) < 0.36 ? 'floor' : 'chair',
    x: +x.toFixed(3),
    z: +z.toFixed(3),
    yaw: f.yaw,
  });
  S.people.push(h);
  joinGroup(f.id, h.id);
  changed('obj');
  render();
  toast(`Someone is sitting on ${f.name}. They move and turn with it.`);
}
/* turning a piece takes the people grouped with it round too */
function turn(f, from) {
  const g = groupOf(f.id);
  if (!g || !g.together) return;
  const was = { ...f, yaw: from };
  S.people.forEach((h) => {
    if (!g.ids.includes(h.id) || !standsOn(was, h.x, h.z)) return;
    const [x, z] = toPlan(f, ...toLocal(was, h.x, h.z));
    h.x = +x.toFixed(4);
    h.z = +z.toFixed(4);
    h.yaw = +(((((h.yaw + f.yaw - from) % 360) + 540) % 360) - 180).toFixed(1);
  });
}
export function renderFurniture() {
  const pick = el('select');
  pick.id = 'f-frn-new';
  pick.setAttribute('aria-label', 'Kind of furniture to add');
  Object.entries(FURN).forEach(([k, t]) => pick.append(new Option(t.label, k)));
  const s = sec('Gallery furniture');
  const row = el('div', 'row');
  row.append(
    pick,
    btn('+ Add furniture', () => addKind(pick.value)),
  );
  s.append(
    row,
    el(
      'p',
      'note',
      'Seats and plinths at usual gallery sizes, which you can change. Each blocks projector light at its real height. Drag one in the 3D view to move it.',
    ),
  );
  const list = el('div', 'list');
  all().forEach((f) => {
    const it = el('button', 'item');
    it.type = 'button';
    it.setAttribute('aria-current', S.sel && S.sel.id === f.id ? 'true' : 'false');
    const d = el('span', 'dot');
    d.style.background = 'var(--prop)';
    const mid = el('div'),
      n = sitters(f).length;
    mid.style.minWidth = '0';
    mid.append(el('div', 'nm', esc(f.name)), el('div', 'sub', sizeText(f) + (n ? ` · ${n} sitting` : '')));
    it.append(d, mid, el('div', 'ro'));
    it.addEventListener('click', () => select('frn', f.id));
    list.append(it);
  });
  if (!all().length) list.append(el('p', 'note', 'No furniture yet.'));
  s.append(list);
  panel.append(s);
  const f = S.sel && S.sel.kind === 'frn' && all().find((a) => a.id === S.sel.id);
  if (f) panel.append(editor(f), groupSec('frn', f));
}
function editor(f) {
  const e = sec(f.name, [
    btn('Duplicate', () => add({ ...f, id: uid('f'), name: f.name + ' copy' })),
    btn(
      'Delete',
      () => {
        S.furniture = all().filter((a) => a !== f);
        if (!S.furniture.length) delete S.furniture;
        S.sel = null;
        changed('obj');
        drawLegend();
        render();
      },
      'btn sm danger',
    ),
  ]);
  const nm = el('input');
  nm.type = 'text';
  nm.id = 'f-' + f.id + '-name';
  nm.value = f.name;
  nm.addEventListener('input', () => {
    f.name = nm.value;
    changed('obj');
  });
  let kind = f.kind,
    yaw = f.yaw;
  const g = el('div', 'grid2');
  g.append(
    fld('Name', nm, { wide: true }),
    fld(
      'Kind',
      sel(
        f,
        'kind',
        Object.entries(FURN).map(([k, t]) => [k, t.label]),
        {
          after: () => {
            /* a new kind comes at its own size, and a name it was given automatically follows */
            const { w, d, h, label } = FURN[f.kind];
            Object.assign(f, { w, d, h });
            if (f.name.startsWith(FURN[kind].label + ' ')) f.name = label + f.name.slice(FURN[kind].label.length);
            kind = f.kind;
            render();
          },
        },
      ),
    ),
    fld(
      'Facing (yaw °)',
      num(f, 'yaw', {
        kind: 'n',
        step: 5,
        min: -360,
        max: 360,
        after: () => {
          turn(f, yaw);
          yaw = f.yaw;
        },
      }),
    ),
    fld('Width', num(f, 'w', { min: 0.2, max: 10 })),
    fld('Depth', num(f, 'd', { min: 0.2, max: 10 })),
    fld('Height', num(f, 'h', { min: 0.1, max: 4 })),
    fld('X (centre)', num(f, 'x', { min: -500, max: 1500 })),
    fld('Z (centre)', num(f, 'z', { min: -500, max: 1500 })),
  );
  e.append(g);
  if (seatOf(f) != null) {
    const on = sitters(f).map((h) => personLabel(h, S.people.indexOf(h))),
      row = el('div', 'row');
    row.append(btn('Seat someone here', () => seatSomeone(f)));
    e.append(
      row,
      el(
        'p',
        'note',
        `The seat is ${fmtLen(seatOf(f))} high. ${on.length ? `Sitting here: ${esc(on.join(', '))}.` : 'Nobody is sitting here.'}`,
      ),
    );
  }
  return e;
}
