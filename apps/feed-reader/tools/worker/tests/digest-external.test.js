// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './d1-shim.js';
import { createWorker } from '../src/index.js';
import * as store from '../src/store.js';

const NOW = new Date('2026-12-17T12:00:00Z');

async function setup({ itemCount = 3, apiKey } = {}) {
  const env = { DB: createTestDb(), PASSPHRASE: 'p', ...(apiKey ? { ANTHROPIC_API_KEY: apiKey } : {}) };
  const feedId = await store.addFeed(env.DB, { title: 'VGC', url: 'https://vgc/feed' });
  await store.upsertItems(env.DB, feedId, Array.from({ length: itemCount }, (_, i) => ({
    url: `https://vgc/${i}`, title: `Story ${i}`, published: new Date(NOW.getTime() - i * 60_000).toISOString(), media: [],
  })), NOW);
  const fetched = [];
  const worker = createWorker({ now: () => NOW, fetchFn: async (url) => { fetched.push(url); return new Response('{}', { status: 500 }); } });
  const call = (method, path, body) => worker.fetch(new Request(`https://w.test${path}`, {
    method, headers: { Authorization: 'Bearer p', 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  return { env, call, fetched };
}

test('GET /config reports whether the Claude API key is set', async () => {
  assert.deepEqual(await (await (await setup()).call('GET', '/config')).json(), { claudeApi: false });
  assert.deepEqual(await (await (await setup({ apiKey: 'k' })).call('GET', '/config')).json(), { claudeApi: true });
});

test('POST /digest without an API key returns 503 with a clear message and calls nothing', async () => {
  const { call, fetched } = await setup();
  const res = await call('POST', '/digest', {});
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'The Claude API key is not set on the Worker.' });
  assert.equal(fetched.length, 0);
});

test('GET /digest/prompt returns the digest prompt and the ids it covers, newest 200 only', async () => {
  const { call } = await setup({ itemCount: 205 });
  const { prompt, itemIds } = await (await call('GET', '/digest/prompt')).json();
  assert.equal(itemIds.length, 200);
  assert.match(prompt, /Industry news/);
  assert.match(prompt, /Story 0\b/);
  assert.doesNotMatch(prompt, /Story 200\b/);
});

test('GET /digest/prompt with nothing unread returns 400', async () => {
  const { call } = await setup({ itemCount: 0 });
  const res = await call('GET', '/digest/prompt');
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'nothing unread' });
});

test('POST /digests stores a digest written elsewhere', async () => {
  const { env, call } = await setup();
  const res = await call('POST', '/digests', { markdown: '## Releases\n- A [VGC](https://vgc/0)', itemIds: [1, 2] });
  assert.equal(res.status, 201);
  const digest = await res.json();
  assert.deepEqual({ itemIds: digest.itemIds, markdown: digest.markdown, created: digest.created }, { itemIds: [1, 2], markdown: '## Releases\n- A [VGC](https://vgc/0)', created: NOW.toISOString() });
  assert.equal((await store.listDigests(env.DB))[0].id, digest.id);
});

test('POST /digests rejects empty markdown, oversized markdown and bad ids', async () => {
  const { call } = await setup();
  assert.equal((await call('POST', '/digests', { markdown: '  ', itemIds: [1] })).status, 400);
  assert.equal((await call('POST', '/digests', { markdown: 'x'.repeat(100_001), itemIds: [1] })).status, 400);
  assert.equal((await call('POST', '/digests', { markdown: 'ok', itemIds: ['1'] })).status, 400);
});
