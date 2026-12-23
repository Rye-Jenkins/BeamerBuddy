// Venue → Doors & openings: add them, choose their wall, size and swing, and see what's in the way.
import { clearWidth, freeSpot, holesOverlap, isDoorway } from '../../core/openings.js';
import { openingText, openingWarnings, openingsNow, roomWalls } from '../../scene/doors.js';
import { fmtLen } from '../../state/bound.js';
import { S, tab } from '../../state/live.js';
import { newOpening, uid } from '../../state/plan.js';
import { $, el, esc, toast } from '../dom.js';
import { btn, changed, chk, fld, num, panel, render, sec, sel, select } from '../panel.js';

/* put o on the first wall with room for it, starting with the one asked for; false when there is none */
function settle(o, first) {
  const walls = roomWalls(),
    all = openingsNow(walls);
  /* by default the wall opposite the usual screen wall, then the longest first */
  const order = [...walls].sort(
    (a, b) => (b.key === first) - (a.key === first) || (b.key === 'wB') - (a.key === 'wB') || b.len - a.len,
  );
  if (o.sill + o.h > S.room.H) o.h = Math.max(0.3, S.room.H - o.sill);
  for (const w of order) {
    const at = freeSpot(
      w.len,
      o.w,
      all.filter((x) => x.wall === w && x.p && x.o !== o).map((x) => x.p),
    );
    if (at == null) continue;
    o.wall = w.key;
    o.at = +at.toFixed(4);
    return true;
  }
  return false;
}
function add(o) {
  if (!settle(o, o.wall)) {
    toast('No wall has room for another one. Make a wall longer, or move a door along.');
    return;
  }
  S.room.openings = [...(S.room.openings || []), o];
  S.sel = { kind: 'opn', id: o.id };
  changed('surf');
  render();
  /* the new one's fields open below the list: go straight to its name */
  const f = $('#f-' + o.id + '-name');
  if (f) f.focus();
}
/* the wall's start, in words: what "Distance from" is measured from */
function startOf(wall, walls) {
  if (!wall) return 'wall start';
  if (wall.key === 'wF' || wall.key === 'wB') return 'left wall';
  if (wall.key === 'wL' || wall.key === 'wR') return 'front wall';
  const i = walls.indexOf(wall);
  return walls[(i + walls.length - 1) % walls.length].label;
}
/* text that changes with the plan while the panel stays put */
let said = '';
export function updateDoors() {
  if (tab !== 'venue') return;
  const ul = $('#doorwarn');
  if (!ul) return;
  const ws = openingWarnings(),
    all = openingsNow();
  const html = ws.length
    ? ws.map((w) => `<li class="${w.lvl}">${esc(w.t)}</li>`).join('')
    : all.length
      ? '<li class="ok">Nothing stands in a doorway.</li>'
      : '';
  /* a live region: written only when it changes, so it is read out once */
  if (html !== said || !ul.childNodes.length) ul.innerHTML = said = html;
  for (const x of all) {
    const t = $(`[data-op="${x.o.id}"]`);
    if (t) t.textContent = openingText(x);
    const c = $('#opclear');
    if (c && S.sel && S.sel.id === x.o.id)
      c.textContent = isDoorway(x.o)
        ? `Clear width to walk through: about ${fmtLen(clearWidth(x.o))}${x.o.kind === 'door' ? ' with the door fully open' : ''}.`
        : 'Too high or too low to walk through, so it works as a window or hatch.';
  }
}
export function renderDoors() {
  const walls = roomWalls(),
    all = openingsNow(walls);
  const s = sec('Doors & openings', [
    btn('+ Add door', () => add(newOpening('door'))),
    btn('+ Add opening', () => add(newOpening('opening'))),
  ]);
  s.append(
    el(
      'p',
      'note',
      'Real holes in the wall: you can see, walk and project through them, and a closed door blocks light and sight. Drag one along its wall in the 3D view. A wall with an opening blocks light from behind it everywhere else.',
    ),
  );
  const list = el('div', 'list');
  all.forEach((x) => {
    const it = el('button', 'item');
    it.type = 'button';
    it.setAttribute('aria-current', S.sel && S.sel.id === x.o.id ? 'true' : 'false');
    const d = el('span', 'dot');
    d.style.background = x.o.kind === 'door' ? 'var(--prop)' : 'transparent';
    d.style.border = '1px solid var(--edge)';
    const mid = el('div'),
      sub = el('div', 'sub');
    mid.style.minWidth = '0';
    sub.dataset.op = x.o.id;
    mid.append(el('div', 'nm', esc(x.o.name)), sub);
    it.append(d, mid, el('div', 'ro'));
    it.addEventListener('click', () => select('opn', x.o.id));
    list.append(it);
  });
  if (!all.length) list.append(el('p', 'note', 'No doors or openings yet.'));
  const warn = el('ul', 'msgs');
  warn.id = 'doorwarn';
  warn.setAttribute('role', 'status');
  s.append(list, warn);
  if (all.length)
    s.append(
      el(
        'p',
        'note',
        'Clear widths and blocked-door warnings are a planning aid, not a code check. Confirm exits, door widths and routes with the venue and your local fire authority.',
      ),
    );
  panel.append(s);
  const x = S.sel && S.sel.kind === 'opn' && all.find((a) => a.o.id === S.sel.id);
  if (x) panel.append(editor(x, walls));
}
function editor({ o, wall }, walls) {
  const door = o.kind === 'door',
    on = 'surf';
  const e = sec(o.name, [
    btn('Duplicate', () => add({ ...o, id: uid('d'), name: o.name + ' copy' })),
    btn(
      'Delete',
      () => {
        S.room.openings = S.room.openings.filter((a) => a !== o);
        if (!S.room.openings.length) delete S.room.openings;
        S.sel = null;
        changed(on);
        render();
      },
      'btn sm danger',
    ),
  ]);
  const nm = el('input');
  nm.type = 'text';
  nm.id = 'f-' + o.id + '-name';
  nm.value = o.name;
  nm.addEventListener('input', () => {
    o.name = nm.value;
    changed(on);
  });
  /* the wall and place as drawn: kept within the wall's ends, but what was typed is kept if the wall grows back */
  const place = {
    id: o.id,
    get at() {
      const x = openingsNow().find((a) => a.o === o);
      return x && x.p ? x.p.x0 : o.at;
    },
    set at(v) {
      o.at = v;
    },
    wall: o.wall || '',
  };
  const g = el('div', 'grid2');
  g.append(
    fld('Name', nm, { wide: true }),
    fld(
      'Type',
      sel(
        o,
        'kind',
        [
          ['door', 'Door'],
          ['opening', 'Opening (no door)'],
        ],
        { on, after: () => render() },
      ),
    ),
    fld(
      'Wall',
      sel(
        place,
        'wall',
        [...(wall ? [] : [['', 'Choose a wall…']]), ...walls.map((w) => [w.key, `${w.label} (${fmtLen(w.len, 1)})`])],
        {
          on,
          after: () => {
            const w = walls.find((a) => a.key === place.wall);
            if (!w) return;
            o.wall = w.key;
            const near = openingsNow().find((a) => a.o === o);
            /* keep the same distance along unless another opening is there */
            const taken = openingsNow().some(
              (a) => a.o !== o && a.p && near.p && a.wall === near.wall && holesOverlap(a.p, near.p),
            );
            if (taken) settle(o, w.key);
            render();
          },
        },
      ),
    ),
    fld(`Distance from ${startOf(wall, walls)}`, num(place, 'at', { min: 0, max: 500, on })),
    fld('Width', num(o, 'w', { min: 0.3, max: 100, on })),
    fld('Height', num(o, 'h', { min: 0.3, max: 60, on })),
    fld('Bottom above floor', num(o, 'sill', { min: 0, max: 59, on })),
  );
  if (door)
    g.append(
      fld(
        'Hinges, seen from inside',
        sel(
          o,
          'hinge',
          [
            ['l', 'On the left'],
            ['r', 'On the right'],
          ],
          { on },
        ),
      ),
      fld(
        'Opens',
        sel(
          o,
          'swing',
          [
            ['in', 'Into the room'],
            ['out', 'Out of the room'],
          ],
          { on },
        ),
      ),
    );
  e.append(g);
  if (door) e.append(chk(o, 'open', 'Door is open', { on }));
  const c = el('p', 'note');
  c.id = 'opclear';
  e.append(c);
  return e;
}
