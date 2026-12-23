// Groups: objects that move as one. S.groups = [{ id, ids: [object ids], together }] and is absent until the first
// group is made. together false keeps the group but lets its members move on their own.
import { S } from './live.js';
import { uid } from './plan.js';

const LISTS = [
  ['proj', 'projectors'],
  ['scr', 'screens'],
  ['rsr', 'risers'],
  ['ppl', 'people'],
  ['frn', 'furniture'],
];
/* everything that can be grouped, as { kind, o }. People placed by a crowd area belong to that area instead */
export function groupables() {
  return LISTS.flatMap(([kind, k]) =>
    (S[k] || []).filter((o) => !String(o.aud || '').startsWith('c:')).map((o) => ({ kind, o })),
  );
}
/* the group an object is in, or null; members since deleted don't count */
export function groupOf(id) {
  const g = (S.groups || []).find((x) => x.ids.includes(id));
  return g && membersOf(g).length > 1 ? g : null;
}
export function membersOf(g) {
  return groupables().filter((x) => g.ids.includes(x.o.id));
}
/* put two objects in one group, bringing along whatever each is already grouped with */
export function joinGroup(a, b) {
  const ga = groupOf(a),
    gb = groupOf(b),
    ids = new Set([a, b]);
  for (const g of [ga, gb]) if (g) membersOf(g).forEach((x) => ids.add(x.o.id));
  const id = (ga || gb || { id: uid('g') }).id;
  S.groups = (S.groups || []).filter((g) => !g.ids.some((i) => ids.has(i)));
  S.groups.push({ id, ids: [...ids], together: true });
  tidy();
}
export function leaveGroup(id) {
  (S.groups || []).forEach((g) => (g.ids = g.ids.filter((i) => i !== id)));
  tidy();
}
export function ungroup(g) {
  S.groups = S.groups.filter((x) => x !== g);
  tidy();
}
/* drop groups of fewer than two, and the list itself once empty */
function tidy() {
  const gs = (S.groups || []).filter((g) => membersOf(g).length > 1);
  if (gs.length) S.groups = gs;
  else delete S.groups;
}
