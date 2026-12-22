// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyList, loadDraft, saveDraft, modeFor } from '../js/draft.mjs';

/** In-memory stand-in for localStorage. @created Claude (claude-opus-5-5) — 2026-12-21 */
function memoryStorage(initial = {}) {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
}

test('modeFor picks view for #v<N>= and the original #d= links, with a payload', () => {
  assert.deepEqual(modeFor('#v1=abc'), { mode: 'view', version: 1, payload: 'abc' });
  assert.deepEqual(modeFor('#v12=abc'), { mode: 'view', version: 12, payload: 'abc' });
  assert.deepEqual(modeFor('#d=abc'), { mode: 'view', version: 1, payload: 'abc' });
  assert.deepEqual(modeFor('#v1='), { mode: 'edit' });
  assert.deepEqual(modeFor('#v=abc'), { mode: 'edit' });
  assert.deepEqual(modeFor('#d='), { mode: 'edit' });
  assert.deepEqual(modeFor(''), { mode: 'edit' });
  assert.deepEqual(modeFor('#other'), { mode: 'edit' });
});

test('emptyList uses the given year', () => {
  assert.deepEqual(emptyList(new Date(2026, 5, 1)), { v: 1, name: '', year: 2026, title: '', intro: '', ranked: false, items: [] });
});

test('loadDraft returns an empty list for corrupt JSON', () => {
  const list = loadDraft(memoryStorage({ 'favourite-things:draft': '{oops' }));
  assert.equal(list.items.length, 0);
  assert.equal(list.year, new Date().getFullYear());
});

test('loadDraft returns an empty list when storage throws', () => {
  const broken = { getItem: () => { throw new Error('SecurityError'); } };
  assert.equal(loadDraft(broken).items.length, 0);
});

test('saveDraft returns false when storage throws', () => {
  const full = { setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.equal(saveDraft(emptyList(), full), false);
});

test('draft round trips through storage', () => {
  const storage = memoryStorage();
  const list = { v: 1, name: 'Alex', year: 2026, title: '', intro: 'Hi', ranked: true, items: [{ kind: 'game', id: '620', title: 'Portal 2', sub: '', img: '', bg: '', note: 'Yes' }] };
  assert.equal(saveDraft(list, storage), true);
  assert.ok('favourite-things:draft' in storage.data);
  assert.deepEqual(loadDraft(storage), list);
});
