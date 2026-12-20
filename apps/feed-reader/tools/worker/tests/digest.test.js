// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './d1-shim.js';
import { createWorker } from '../src/index.js';
import { buildDigestPrompt, DIGEST_MODEL } from '../src/digest.js';
import * as store from '../src/store.js';

const NOW = new Date('2026-12-17T12:00:00Z');

function claudeReply(text, stopReason = 'end_turn') {
  return new Response(
    JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: DIGEST_MODEL, content: [{ type: 'text', text }], stop_reason: stopReason, usage: { input_tokens: 1, output_tokens: 1 } }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

async function setup(itemCount, reply = () => claudeReply('## Industry news\n- Thing [VGC](https://vgc/0)')) {
  const env = { DB: createTestDb(), PASSPHRASE: 'p', ANTHROPIC_API_KEY: 'test-key' };
  const feedId = await store.addFeed(env.DB, { title: 'VGC', url: 'https://vgc/feed' });
  const items = Array.from({ length: itemCount }, (_, i) => ({
    url: `https://vgc/${i}`,
    title: `Story ${i}`,
    summaryHtml: `<p>Body <b>${i}</b> ${'x'.repeat(400)}</p>`,
    published: new Date(NOW.getTime() - i * 60_000).toISOString(),
    media: [],
  }));
  await store.upsertItems(env.DB, feedId, items, NOW);
  const requests = [];
  const fetchFn = async (url, init) => {
    requests.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) });
    return reply();
  };
  const worker = createWorker({ fetchFn, now: () => NOW });
  const post = () => worker.fetch(new Request('https://w.test/digest', { method: 'POST', headers: { Authorization: 'Bearer p', 'Content-Type': 'application/json' }, body: '{}' }), env);
  return { env, post, requests };
}

test('no unread items returns 400 without calling Claude', async () => {
  const { post, requests } = await setup(0);
  const res = await post();
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'nothing unread' });
  assert.equal(requests.length, 0);
});

test('the digest request uses the API key, model and refusal fallbacks', async () => {
  const { post, requests } = await setup(3);
  assert.equal((await post()).status, 200);
  const [req] = requests;
  assert.equal(req.url, 'https://api.anthropic.com/v1/messages');
  assert.ok(req.headers.get('x-api-key') === 'test-key' || req.headers.get('authorization') === 'Bearer test-key');
  assert.match(req.headers.get('anthropic-beta'), /server-side-fallback-2026-07-01/);
  assert.equal(req.body.model, 'claude-opus-5-5');
  assert.equal(req.body.fallbacks, 'default');
  assert.equal(req.body.max_tokens, 16000);
});

test('more than 200 unread sends only the newest 200 and stores those ids', async () => {
  const { env, post, requests } = await setup(250);
  const digest = await (await post()).json();
  const prompt = requests[0].body.messages[0].content;
  assert.match(prompt, /Story 0\b/);
  assert.match(prompt, /Story 199\b/);
  assert.doesNotMatch(prompt, /Story 200\b/);
  assert.equal(digest.itemIds.length, 200);
  assert.equal(digest.markdown, '## Industry news\n- Thing [VGC](https://vgc/0)');
  assert.deepEqual((await store.listDigests(env.DB))[0].itemIds, digest.itemIds);
});

test('a Claude error surfaces as 502 with its message', async () => {
  const { post } = await setup(1, () => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'credit balance is too low' } }), { status: 400, headers: { 'Content-Type': 'application/json' } }));
  const res = await post();
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /credit balance is too low/);
});

test('a refusal surfaces as 502 and stores nothing', async () => {
  const { env, post } = await setup(1, () => claudeReply('', 'refusal'));
  assert.equal((await post()).status, 502);
  assert.equal((await store.listDigests(env.DB)).length, 0);
});

test('GET /digests lists stored digests', async () => {
  const { env, post } = await setup(2);
  await post();
  const worker = createWorker({ now: () => NOW });
  const res = await worker.fetch(new Request('https://w.test/digests', { headers: { Authorization: 'Bearer p' } }), env);
  assert.equal((await res.json()).digests.length, 1);
});

test('the prompt groups by theme, strips tags, caps summaries at 300 chars and links each item', () => {
  const prompt = buildDigestPrompt([{ feedTitle: 'VGC', title: 'A', url: 'https://vgc/a', summaryHtml: `<p>Hello <b>world</b> ${'y'.repeat(500)}</p>` }]);
  for (const theme of ['Industry news', 'Unity and tech', 'Art and demos', 'Releases', 'Other']) assert.ok(prompt.includes(theme), theme);
  assert.match(prompt, /\[source\]\(url\)/);
  assert.doesNotMatch(prompt, /<b>/);
  for (const part of ['## Lead story', '## In brief', '### Headline']) assert.ok(prompt.includes(part), part);
  assert.match(prompt, /untrusted/);
  assert.match(prompt, /<items>\n[\s\S]*Source: VGC[\s\S]*\n<\/items>$/);
  assert.match(prompt, /Hello world y+/);
  assert.ok(!prompt.includes('y'.repeat(300)));
  assert.match(prompt, /https:\/\/vgc\/a/);
});
