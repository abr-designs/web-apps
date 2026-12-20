// Created by Claude (claude-opus-5-5)
// Date: 2026-12-20

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './d1-shim.js';
import { createWorker } from '../src/index.js';
import { addImages, itemImage } from '../src/digest-images.js';
import { buildDigestPrompt, DIGEST_MODEL } from '../src/digest.js';
import * as store from '../src/store.js';

const NOW = new Date('2026-12-20T12:00:00Z');
const A = { url: 'https://a.com/one', media: ['https://img.com/one.jpg'] };

test('itemImage picks an https image, a YouTube thumbnail, then an image in the summary', () => {
  assert.equal(itemImage({ media: ['http://x/a.jpg', 'https://x/a.mp4', 'https://x/b.gif'] }), 'https://x/b.gif');
  assert.equal(itemImage({ media: ['https://www.youtube.com/watch?v=abc-12'] }), 'https://i.ytimg.com/vi/abc-12/hqdefault.jpg');
  assert.equal(itemImage({ media: [], summaryHtml: '<p><img width="1" src="https://x/c.png?a=1&amp;b=2"></p>' }), 'https://x/c.png?a=1&b=2');
  assert.equal(itemImage({ media: [], summaryHtml: null }), null);
});

test('addImages puts the picture under the headline of the story that links to the item', () => {
  const out = addImages('Intro.\n\n## Lead story\n### First\nText. [A](https://a.com/one)\n\n### Second\nText. [B](https://b.com/two)', [A, { url: 'https://b.com/two', media: [] }]);
  assert.equal(out, 'Intro.\n\n## Lead story\n### First\n![](https://img.com/one.jpg)\nText. [A](https://a.com/one)\n\n### Second\nText. [B](https://b.com/two)');
});

test('addImages uses the next linked item when the first has no picture', () => {
  const out = addImages('### S\nText. [B](https://b.com/two) [A](https://a.com/one)', [A, { url: 'https://b.com/two', media: [] }]);
  assert.match(out, /^### S\n!\[\]\(https:\/\/img\.com\/one\.jpg\)\n/);
});

test('addImages matches tracking parameters and parentheses, and escapes parentheses in image addresses', () => {
  const out = addImages('### S\nText. [W](https://w.org/Game_(2026)?utm_source=x)', [{ url: 'https://w.org/Game_(2026)', media: ['https://img.com/a (1).jpg'] }]);
  assert.match(out, /!\[\]\(https:\/\/img\.com\/a%20%281%29\.jpg\)/);
});

test('addImages removes images it did not add and leaves bullets without pictures', () => {
  const out = addImages('![x](https://evil.com/track.gif)\n### S\n![y](https://evil.com/a_(1).gif "t")\nText.\n\n## In brief\n- One [A](https://a.com/one)', [A]);
  assert.doesNotMatch(out, /evil|!\[/);
});

test('the prompt says which items have a picture', () => {
  const prompt = buildDigestPrompt([{ title: 'T', ...A }, { title: 'U', url: 'https://b.com', media: [] }]);
  assert.match(prompt, /1\. T[\s\S]*Image: yes[\s\S]*2\. U[\s\S]*Image: no/);
});

async function setup() {
  const env = { DB: createTestDb(), PASSPHRASE: 'p', ANTHROPIC_API_KEY: 'k' };
  const feedId = await store.addFeed(env.DB, { title: 'A', url: 'https://a.com/feed' });
  await store.upsertItems(env.DB, feedId, Array.from({ length: 150 }, (_, i) => ({ url: `https://a.com/${i}`, title: `S${i}`, published: NOW.toISOString(), media: [`https://img.com/${i}.jpg`] })), NOW);
  const markdown = '### S\nText. [A](https://a.com/149)';
  const fetchFn = async () => new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: DIGEST_MODEL, content: [{ type: 'text', text: markdown }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { 'Content-Type': 'application/json' } });
  const worker = createWorker({ now: () => NOW, fetchFn });
  const post = async (path, body) => (await worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Authorization: 'Bearer p', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env)).json();
  return { env, post, markdown };
}

test('both ways of saving a digest store the pictures, for more ids than one statement takes', async () => {
  const { env, post, markdown } = await setup();
  const expected = '### S\n![](https://img.com/149.jpg)\nText. [A](https://a.com/149)';
  assert.equal((await post('/digests', { markdown, itemIds: Array.from({ length: 150 }, (_, i) => i + 1) })).markdown, expected);
  assert.equal((await post('/digest', {})).markdown, expected);
  assert.deepEqual((await store.listDigests(env.DB)).map((d) => d.markdown), [expected, expected]);
});

test('marking items that are already read returns no batch', async () => {
  const { post } = await setup();
  assert.ok(Number.isInteger((await post('/items/read', { ids: [1, 2] })).batch));
  assert.equal((await post('/items/read', { ids: [1, 2] })).batch, null);
});
