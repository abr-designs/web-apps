// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi, AuthError, ApiError } from '../js/api.js';

function api(respond) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    return respond(url, init);
  };
  return { calls, client: createApi({ baseUrl: 'https://w.example.workers.dev/', passphrase: 'secret', fetchFn }) };
}

test('requests send the passphrase and JSON body to the Worker URL', async () => {
  const { calls, client } = api(() => new Response('{"ok":true}', { status: 200 }));
  assert.deepEqual(await client.post('/items/read', { ids: [1] }), { ok: true });
  assert.equal(calls[0].url, 'https://w.example.workers.dev/items/read');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer secret');
  assert.equal(calls[0].init.body, '{"ids":[1]}');
  assert.equal(calls[0].init.keepalive, false);
});

test('a post can ask the browser to finish it after the page closes', async () => {
  const { calls, client } = api(() => new Response('{"ok":true}', { status: 200 }));
  await client.post('/items/read', { ids: [1] }, { keepalive: true });
  assert.equal(calls[0].init.keepalive, true);
});

test('a 401 throws AuthError', async () => {
  const { client } = api(() => new Response('{"error":"unauthorized"}', { status: 401 }));
  await assert.rejects(client.get('/items'), AuthError);
});

test('other errors throw ApiError with the Worker message and status', async () => {
  const { client } = api(() => new Response('{"error":"nothing unread"}', { status: 400 }));
  await assert.rejects(client.post('/digest'), (error) => error instanceof ApiError && error.status === 400 && error.message === 'nothing unread');
});

test('a raw text body is sent as XML for OPML import', async () => {
  const { calls, client } = api(() => new Response('{"added":2}', { status: 200 }));
  await client.postText('/feeds/import', '<opml/>');
  assert.equal(calls[0].init.headers['Content-Type'], 'text/xml');
  assert.equal(calls[0].init.body, '<opml/>');
});
