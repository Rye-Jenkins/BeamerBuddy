// Groups: joining, merging, leaving, and what happens to a group when its objects are deleted.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { groupOf, joinGroup, leaveGroup, membersOf, ungroup } from '../../src/state/groups.js';
import { S, setS } from '../../src/state/live.js';

beforeEach(() =>
  setS({
    projectors: [{ id: 'p1' }, { id: 'p2' }],
    screens: [{ id: 's1' }, { id: 's2' }],
    risers: [],
    people: [{ id: 'h1' }, { id: 'h2', aud: 'c:1' }],
  }),
);
const ids = (id) => membersOf(groupOf(id)).map((m) => m.o.id);

test('two objects joined share a group that moves together', () => {
  joinGroup('p1', 's1');
  assert.deepEqual(ids('s1'), ['p1', 's1']);
  assert.equal(groupOf('p1').together, true);
  assert.equal(groupOf('p2'), null);
});
test('joining two groups merges them into one', () => {
  joinGroup('p1', 's1');
  joinGroup('p2', 's2');
  joinGroup('p1', 's2');
  assert.equal(S.groups.length, 1);
  assert.deepEqual(ids('p2'), ['p1', 'p2', 's1', 's2']);
});
test('an object can leave; the last pair splitting removes the group', () => {
  joinGroup('p1', 's1');
  joinGroup('p1', 'h1');
  leaveGroup('h1');
  assert.deepEqual(ids('p1'), ['p1', 's1']);
  leaveGroup('s1');
  assert.equal(groupOf('p1'), null);
  assert.equal('groups' in S, false);
});
test('ungroup frees everything', () => {
  joinGroup('p1', 's1');
  ungroup(groupOf('p1'));
  assert.equal(groupOf('s1'), null);
});
test('a deleted member leaves no group of one', () => {
  joinGroup('p1', 's1');
  S.screens = [];
  assert.equal(groupOf('p1'), null);
});
test('people in a crowd area are never members', () => {
  joinGroup('p1', 'h2');
  assert.equal(groupOf('p1'), null);
});
