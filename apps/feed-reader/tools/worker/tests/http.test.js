// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './d1-shim.js';
import { createWorker } from '../src/index.js';
import * as store from '../src/store.js';

const NOW = new Date('2026-12-17T12:00:00Z');
const ORIGIN = 'https://abr-designs.github.io';

async function setup() {
  const env = { DB: createTestDb(), PASSPHRASE: 'correct horse' };
  const worker = createWorker({ now: () => NOW, fetchFn: async () => new Response('', { status: 500 }) });
  const feedId = await store.addFeed(env.DB, { title: 'VGC', url: 'https://vgc/feed' });
  await store.upsertItems(env.DB, feedId, ['a', 'b'].map((s) => ({ url: `https://vgc/${s}`, title: s, published: '2026-12-17T00:00:00.000Z', media: [] })), NOW);
  const call = (method, path, { body, auth = 'correct horse', origin = ORIGIN } = {}) =>
    worker.fetch(
      new Request(`https://worker.test${path}`, {
        method,
        headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(origin ? { Origin: origin } : {}), 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
  return { env, call, feedId };
}

test('every route rejects a missing or wrong passphrase with 401', async () => {
  const { call } = await setup();
  for (const [method, path] of [['GET', '/items?state=unread'], ['POST', '/items/read'], ['GET', '/feeds'], ['POST', '/digest'], ['POST', '/refresh'], ['GET', '/nope']]) {
    for (const auth of [null, 'wrong']) {
      const res = await call(method, path, { auth, body: method === 'POST' ? {} : undefined });
      assert.equal(res.status, 401, `${method} ${path} with ${auth}`);
      assert.deepEqual(await res.json(), { error: 'unauthorized' });
    }
  }
});

test('preflight from an allowed origin gets 204 with CORS headers', async () => {
  const { call } = await setup();
  const res = await call('OPTIONS', '/items', { auth: null });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.match(res.headers.get('Access-Control-Allow-Headers'), /Authorization/);
});

test('a disallowed origin gets no CORS headers', async () => {
  const { call } = await setup();
  const res = await call('GET', '/items?state=unread', { origin: 'https://evil.example' });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
  const local = await call('GET', '/items?state=unread', { origin: 'http://localhost:8080' });
  assert.equal(local.headers.get('Access-Control-Allow-Origin'), 'http://localhost:8080');
});

test('marking read hides items and undo restores them', async () => {
  const { call } = await setup();
  const unread = await (await call('GET', '/items?state=unread')).json();
  assert.equal(unread.items.length, 2);
  const ids = unread.items.map((i) => i.id);

  const marked = await call('POST', '/items/read', { body: { ids } });
  assert.equal(marked.status, 200);
  const { batch } = await marked.json();
  assert.ok(Number.isInteger(batch));
  assert.equal((await (await call('GET', '/items?state=unread')).json()).items.length, 0);

  const undo = await (await call('POST', '/items/read', { body: { undo: batch } })).json();
  assert.deepEqual(undo.ids.sort(), ids.sort());
  assert.equal((await (await call('GET', '/items?state=unread')).json()).items.length, 2);
  assert.equal((await call('POST', '/items/read', { body: { undo: true } })).status, 400);
});

test('mark-read rejects more than 1000 ids', async () => {
  const { call } = await setup();
  const response = await call('POST', '/items/read', { body: { ids: Array.from({ length: 1001 }, (_, i) => i + 1) } });
  assert.equal(response.status, 400);
});

test('wrong passphrases are rate limited per address', async () => {
  const { env, call } = await setup();
  const keys = [];
  env.AUTH_LIMITER = { limit: async ({ key }) => { keys.push(key); return { success: keys.length < 3 }; } };
  assert.equal((await call('GET', '/items', { auth: 'guess 1' })).status, 401);
  assert.equal((await call('GET', '/items', { auth: 'guess 2' })).status, 401);
  assert.equal((await call('GET', '/items', { auth: 'guess 3' })).status, 429);
  assert.equal((await call('GET', '/items')).status, 200, 'the right passphrase is never counted');
  assert.equal(keys.length, 3);
});

test('save with a note, list saved, then unsave', async () => {
  const { call } = await setup();
  const [first] = (await (await call('GET', '/items?state=unread')).json()).items;
  assert.equal((await call('POST', `/items/${first.id}/save`, { body: { note: 'later' } })).status, 200);
  const saved = (await (await call('GET', '/items?state=saved')).json()).items;
  assert.deepEqual(saved.map((i) => [i.id, i.note]), [[first.id, 'later']]);
  assert.equal((await call('DELETE', `/items/${first.id}/save`)).status, 200);
  assert.equal((await (await call('GET', '/items?state=saved')).json()).items.length, 0);
});

test('feeds can be listed, added and removed', async () => {
  const { call, feedId } = await setup();
  const added = await call('POST', '/feeds', { body: { title: 'GDC', url: 'https://gdc/feed' } });
  assert.equal(added.status, 201);
  assert.equal((await (await call('GET', '/feeds')).json()).feeds.length, 2);
  assert.equal((await call('DELETE', `/feeds/${feedId}`)).status, 200);
  assert.deepEqual((await (await call('GET', '/feeds')).json()).feeds.map((f) => f.title), ['GDC']);
});

test('bad input returns 400 and unknown routes 404', async () => {
  const { call } = await setup();
  assert.equal((await call('GET', '/items?state=bogus')).status, 400);
  assert.equal((await call('POST', '/items/read', { body: { ids: 'x' } })).status, 400);
  assert.equal((await call('POST', '/feeds', { body: { title: 'no url' } })).status, 400);
  assert.equal((await call('GET', '/nope')).status, 404);
});
