import { test } from 'node:test';
import assert from 'node:assert/strict';

const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
const { save, saveNow } = await import('../../src/state/storage.js');
const { setS } = await import('../../src/state/live.js');

test('closing the page saves a change that was still waiting, and only then', () => {
  setS({ name: 'Last edit', projectors: [] });
  saveNow();
  assert.equal(kept.has('throwline:plan'), false, 'nothing waiting, nothing written');
  save();
  assert.equal(kept.has('throwline:plan'), false, 'still waiting');
  saveNow();
  assert.equal(JSON.parse(kept.get('throwline:plan')).name, 'Last edit');
  kept.set('throwline:plan', 'from another tab');
  saveNow();
  assert.equal(kept.get('throwline:plan'), 'from another tab', 'an idle tab leaves the saved plan alone');
});
