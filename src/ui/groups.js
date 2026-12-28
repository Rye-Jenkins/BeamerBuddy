// Moving a group as one, and the Group section in the side panel. Which objects are grouped is state/groups.js.
import { clamp } from '../core/units.js';
import { sweep } from '../core/collide.js';
import { personLabel, stats } from '../scene/compute.js';
import { PROJ_CLR, SCR_CLR, ceilAt, dragPoints, startsInside, venueHit } from '../scene/collide.js';
import { siteDims } from '../scene/geometry.js';
import { groupOf, groupables, joinGroup, leaveGroup, membersOf, ungroup } from '../state/groups.js';
import { S } from '../state/live.js';
import { el, esc, toast, touch } from './dom.js';
import { btn, changed, fld, render, sec } from './panel.js';

/* what holds an object's height above the ground; people and risers always stand on it */
const YK = { proj: 'h', scr: 'elev' };
const CEIL_GAP = 0.1;
export const nameOf = ({ kind, o }) => (kind === 'ppl' ? personLabel(o, S.people.indexOf(o)) : o.name);

/* how far past the site an object may be dragged */
export const sitePad = () => (S.mode === 'outdoor' ? 50 : S.mode === 'model' ? 20 : 0);

/* take hold of the group o moves with, before o is moved; null when it moves alone. Then:
   limit(x, z)  the nearest spot to (x, z) that o can move to with no member going through a wall
   limitY(v)    the same for o's height
   follow()     puts the others where o's move takes them
   surf         whether anything in the group is a surface to rebuild */
export function grabGroup(o) {
  const g = groupOf(o.id);
  if (!g || !g.together) return null;
  const all = membersOf(g),
    me = all.find((m) => m.o === o);
  if (!me) return null;
  const at = (m) => ({ ...m, x: m.o.x, z: m.o.z, yk: YK[m.kind], y: YK[m.kind] ? m.o[YK[m.kind]] : 0 });
  const a = at(me),
    others = all
      .filter((m) => m !== me)
      .map((m) => ({ ...at(m), walls: YK[m.kind] && !m.o.pastWalls && !startsInside(m.o, m.kind) }));
  return {
    surf: all.some((m) => m.kind === 'scr' || m.kind === 'rsr'),
    limit(x, z) {
      let dx = x - o.x,
        dz = z - o.z;
      const { W, L } = siteDims(),
        pad = sitePad();
      for (const m of others) {
        const p = m.o;
        /* one already outside may stay where it is */
        dx = clamp(p.x + dx, Math.min(-pad, p.x), Math.max(W + pad, p.x)) - p.x;
        dz = clamp(p.z + dz, Math.min(-pad, p.z), Math.max(L + pad, p.z)) - p.z;
        const hit = m.walls && venueHit(m.kind === 'proj' ? PROJ_CLR : SCR_CLR);
        if (!hit) continue;
        const { y, pts } = dragPoints(p, m.kind);
        const r = sweep({ x: p.x, y, z: p.z }, { x: p.x + dx, y, z: p.z + dz }, hit, pts);
        dx = r.x - p.x;
        dz = r.z - p.z;
      }
      return { x: o.x + dx, z: o.z + dz };
    },
    limitY(v) {
      let lo = -Infinity,
        hi = Infinity;
      for (const m of others) {
        if (!m.yk) continue;
        const { y, pts } = dragPoints(m.o, m.kind),
          top = y + Math.max(...pts.map((p) => p.y));
        lo = Math.max(lo, -Math.max(0, m.o[m.yk]));
        hi = Math.min(hi, Math.max(0, ceilAt() - top - (m.kind === 'proj' ? CEIL_GAP : 0)));
      }
      return o[a.yk] + clamp(v - o[a.yk], lo, hi);
    },
    follow() {
      const dx = o.x - a.x,
        dz = o.z - a.z,
        dy = a.yk ? o[a.yk] - a.y : 0;
      for (const m of others) {
        m.o.x = +(m.x + dx).toFixed(4);
        m.o.z = +(m.z + dz).toFixed(4);
        if (m.yk) m.o[m.yk] = +(m.y + dy).toFixed(4);
      }
    },
  };
}
function regroup(msg) {
  changed('obj');
  render();
  if (msg) toast(msg);
}
/* Shift-click in the 3D view: add the clicked object to the selected one's group, or take it out */
export function toggleGrouped(pk) {
  if (pk.kind === 'opn' || S.sel.kind === 'opn') {
    toast('Doors and openings belong to their wall, so they can’t be grouped.');
    return;
  }
  const all = groupables(),
    a = all.find((m) => m.o.id === S.sel.id),
    b = all.find((m) => m.o.id === pk.id);
  if (!a || !b) {
    toast('People in a crowd area move with that area, so they can’t be grouped.');
    return;
  }
  const g = groupOf(a.o.id);
  if (g && g.ids.includes(b.o.id)) {
    leaveGroup(b.o.id);
    regroup(`${nameOf(b)} is out of the group.`);
  } else {
    joinGroup(a.o.id, b.o.id);
    regroup(`${nameOf(a)} and ${nameOf(b)} now move together.`);
  }
}
/* the side panel's Group section for one object */
export function groupSec(kind, o) {
  const s = sec('Group'),
    g = groupOf(o.id),
    mates = g ? membersOf(g).filter((m) => m.o !== o) : [];
  if (!g) s.append(el('p', 'note', 'Group this with its screen, projector or anything else and they move as one.'));
  else {
    const list = el('ul', 'gmates');
    mates.forEach((m) => {
      const li = el('li', '', `<span>${esc(nameOf(m))}</span>`);
      const b = btn('Take out', () => {
        leaveGroup(m.o.id);
        regroup();
      });
      b.setAttribute('aria-label', `Take ${nameOf(m)} out of the group`);
      li.append(b);
      list.append(li);
    });
    s.append(el('p', 'note', 'Grouped with:'), list);
    const l = el('label', 'check'),
      i = el('input');
    i.type = 'checkbox';
    i.id = `f-${o.id}-together`;
    i.checked = g.together;
    i.addEventListener('change', () => {
      g.together = i.checked;
      changed('obj');
    });
    l.append(i, document.createTextNode('Move together (untick to move one at a time)'));
    s.append(l);
  }
  const row = el('div', 'row');
  const st = kind === 'proj' && stats.proj[o.id],
    scr = st && st.tgt && st.tgt.kind === 'screen' ? st.tgt.ref : null;
  if (scr && !mates.some((m) => m.o === scr))
    row.append(
      btn(`Group with ${scr.name}`, () => {
        joinGroup(o.id, scr.id);
        regroup(`${o.name} and ${scr.name} now move together.`);
      }),
    );
  if (g)
    row.append(
      btn(`Take ${nameOf({ kind, o })} out`, () => {
        leaveGroup(o.id);
        regroup();
      }),
      btn('Ungroup all', () => {
        ungroup(g);
        regroup();
      }),
    );
  if (row.children.length) s.append(row);
  const rest = groupables().filter((m) => m.o !== o && !mates.some((x) => x.o === m.o));
  if (rest.length) {
    const add = el('select');
    add.id = `f-${o.id}-group`;
    add.append(new Option('Choose an object…', ''), ...rest.map((m) => new Option(nameOf(m), m.o.id)));
    add.addEventListener('change', () => {
      if (!add.value) return;
      joinGroup(o.id, add.value);
      regroup();
    });
    s.append(fld('Add to group', add));
  }
  s.append(
    el(
      'p',
      'note',
      (touch() ? '' : 'In the 3D view, Shift-click another object to add it or take it out. ') +
        'Aim, fit and wall buttons still move only the object they belong to.',
    ),
  );
  return s;
}
