// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, runPrompt, runSave } from '../tools/digest/feed-digest.mjs';

function fakeApi(responses) {
  const calls = [];
  const respond = (method) => async (path, body) => {
    calls.push({ method, path, body });
    return responses[`${method} ${path}`];
  };
  return { calls, api: { get: respond('GET'), post: respond('POST') } };
}

test('loadConfig reads .env and lets environment variables win', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fd-'));
  writeFileSync(join(dir, '.env'), 'FEED_READER_URL=https://w.test\nFEED_READER_PASSPHRASE="from file"\n');
  assert.deepEqual(loadConfig(dir, {}), { url: 'https://w.test', passphrase: 'from file' });
  assert.deepEqual(loadConfig(dir, { FEED_READER_PASSPHRASE: 'env' }), { url: 'https://w.test', passphrase: 'env' });
  assert.throws(() => loadConfig(mkdtempSync(join(tmpdir(), 'fd-')), {}), /FEED_READER_URL/);
});

test('runPrompt prints the prompt and remembers which items it covers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fd-'));
  const pending = join(dir, '.pending.json');
  const { api } = fakeApi({ 'GET /digest/prompt': { prompt: 'Write the digest', itemIds: [4, 5] } });
  const out = [];
  await runPrompt({ api, pendingPath: pending, write: (text) => out.push(text) });
  assert.deepEqual(out, ['Write the digest']);
  assert.deepEqual(JSON.parse(readFileSync(pending, 'utf8')), { itemIds: [4, 5] });
});

test('runSave posts the markdown with the remembered ids, then clears them', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fd-'));
  const pending = join(dir, '.pending.json');
  writeFileSync(pending, JSON.stringify({ itemIds: [4, 5] }));
  const { api, calls } = fakeApi({ 'POST /digests': { id: 9, itemIds: [4, 5] } });
  const saved = await runSave({ api, pendingPath: pending, markdown: '## Releases\n- A' });
  assert.deepEqual(calls, [{ method: 'POST', path: '/digests', body: { markdown: '## Releases\n- A', itemIds: [4, 5] } }]);
  assert.equal(saved.id, 9);
  assert.equal(existsSync(pending), false);
});

test('runSave without a prompt run first fails with guidance', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fd-'));
  const { api } = fakeApi({});
  await assert.rejects(runSave({ api, pendingPath: join(dir, '.pending.json'), markdown: 'x' }), /Run the prompt step first/);
});
