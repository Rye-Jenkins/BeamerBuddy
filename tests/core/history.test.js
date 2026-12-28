import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHistory } from '../../src/core/history.js';

test('undo and redo step through changes; an unchanged plan is not a step', () => {
  const h = makeHistory();
  h.reset('a');
  assert.equal(h.undo(), null);
  assert.equal(h.record('a'), false);
  h.record('b');
  h.record('c');
  assert.equal(h.undo(), 'b');
  assert.equal(h.undo(), 'a');
  assert.equal(h.canUndo(), false);
  assert.equal(h.redo(), 'b');
  assert.equal(h.canRedo(), true);
});
test('a change after undo drops what was undone', () => {
  const h = makeHistory();
  h.reset('a');
  h.record('b');
  h.undo();
  h.record('c');
  assert.equal(h.canRedo(), false);
  assert.equal(h.undo(), 'a');
});
test('settling after undo keeps redo', () => {
  const h = makeHistory();
  h.reset('a');
  h.record('b');
  h.undo();
  h.settle('a tidied');
  assert.equal(h.record('a tidied'), false);
  assert.equal(h.redo(), 'b');
});
test('old steps fall off the end', () => {
  const h = makeHistory(3);
  h.reset('0');
  for (let i = 1; i < 9; i++) h.record(String(i));
  assert.equal(h.undo(), '7');
  assert.equal(h.undo(), '6');
  assert.equal(h.undo(), null);
});
