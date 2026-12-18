// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './d1-shim.js';
import * as store from '../src/store.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-17T12:00:00Z');

function item(overrides = {}) {
  return {
    guid: 'g1',
    url: 'https://80.lv/articles/x/',
    title: 'X',
    author: 'A',
    published: '2026-12-17T10:00:00.000Z',
    summaryHtml: '<p>x</p>',
    media: ['https://cdn.80.lv/cover.jpg'],
    ...overrides,
  };
}

async function setup() {
  const db = createTestDb();
  const feedId = await store.addFeed(db, { title: '80 Level', url: 'https://80.lv/feed', siteUrl: 'https://80.lv/' });
  return { db, feedId };
}

test('a re-published item with a different date, www., utm params and trailing slash stays one read row', async () => {
  const { db, feedId } = await setup();
  assert.deepEqual(await store.upsertItems(db, feedId, [item()], NOW), { inserted: 1 });
  const [first] = await store.listItems(db, { state: 'unread' });
  await store.markRead(db, [first.id], NOW);

  const again = item({ url: 'http://www.80.lv/articles/x?utm_source=rss', published: '2026-12-18T09:00:00.000Z', guid: 'g2' });
  assert.deepEqual(await store.upsertItems(db, feedId, [again], NOW), { inserted: 0 });

  assert.equal((await store.listItems(db, { state: 'unread' })).length, 0);
  const read = await store.listItems(db, { state: 'read' });
  assert.equal(read.length, 1);
  assert.equal(read[0].readAt, NOW.toISOString());
});

test('listItems returns the item shape the API serves', async () => {
  const { db, feedId } = await setup();
  await store.upsertItems(db, feedId, [item()], NOW);
  const [row] = await store.listItems(db, { state: 'unread' });
  assert.deepEqual(Object.keys(row).sort(), ['author', 'feedId', 'feedTitle', 'id', 'media', 'note', 'published', 'readAt', 'savedAt', 'summaryHtml', 'title', 'url'].sort());
  assert.equal(row.feedTitle, '80 Level');
  assert.deepEqual(row.media, ['https://cdn.80.lv/cover.jpg']);
});

test('unread items are newest first and filter by feed', async () => {
  const { db, feedId } = await setup();
  const other = await store.addFeed(db, { title: 'VGC', url: 'https://vgc/feed', siteUrl: '' });
  await store.upsertItems(db, feedId, [item({ url: 'https://80.lv/a', published: '2026-12-15T00:00:00.000Z' }), item({ url: 'https://80.lv/b', published: '2026-12-16T00:00:00.000Z' })], NOW);
  await store.upsertItems(db, other, [item({ url: 'https://vgc/c' })], NOW);
  assert.deepEqual((await store.listItems(db, { state: 'unread' })).map((i) => i.url), ['https://vgc/c', 'https://80.lv/b', 'https://80.lv/a']);
  assert.deepEqual((await store.listItems(db, { state: 'unread', feedId: other })).map((i) => i.url), ['https://vgc/c']);
});

test('undoRead restores only the batch it names', async () => {
  const { db, feedId } = await setup();
  await store.upsertItems(db, feedId, [item({ url: 'https://80.lv/a' }), item({ url: 'https://80.lv/b' }), item({ url: 'https://80.lv/c' })], NOW);
  const [a, b, c] = (await store.listItems(db, { state: 'unread' })).map((i) => i.id);
  const first = await store.markRead(db, [a], NOW);
  const second = await store.markRead(db, [b, c], NOW);
  assert.notEqual(first, second);
  assert.deepEqual(await store.undoRead(db, first), [a]);
  assert.deepEqual((await store.listItems(db, { state: 'unread' })).map((i) => i.id), [a]);
});

test('markRead and undoRead handle more ids than D1 binds in one statement', async () => {
  const { db, feedId } = await setup();
  const many = Array.from({ length: 250 }, (_, i) => item({ url: `https://80.lv/many/${i}` }));
  await store.upsertItems(db, feedId, many, NOW);
  const ids = (await store.listItems(db, { state: 'unread', limit: 300 })).map((i) => i.id);
  const batch = await store.markRead(db, ids, NOW);
  assert.equal((await store.listItems(db, { state: 'unread', limit: 300 })).length, 0);
  assert.equal((await store.undoRead(db, batch)).length, 250);
  assert.equal((await store.listItems(db, { state: 'unread', limit: 300 })).length, 250);
});

test('removing a feed keeps read items read when it is added back', async () => {
  const { db, feedId } = await setup();
  await store.upsertItems(db, feedId, [item({ url: 'https://80.lv/a' }), item({ url: 'https://80.lv/b' })], NOW);
  const a = (await store.listItems(db, { state: 'unread' })).find((i) => i.url === 'https://80.lv/a');
  await store.markRead(db, [a.id], NOW);
  await store.removeFeed(db, feedId);
  const again = await store.addFeed(db, { title: '80 Level', url: 'https://80.lv/feed' });
  await store.upsertItems(db, again, [item({ url: 'https://80.lv/a' }), item({ url: 'https://80.lv/b' })], NOW);
  assert.deepEqual((await store.listItems(db, { state: 'unread' })).map((i) => i.url), ['https://80.lv/b']);
  assert.deepEqual((await store.listItems(db, { state: 'read' })).map((i) => i.url), ['https://80.lv/a']);
});

test('addFeed ignores a URL that is already stored', async () => {
  const { db } = await setup();
  assert.equal(await store.addFeed(db, { title: 'Again', url: 'https://80.lv/feed' }), null);
  assert.equal((await store.listFeeds(db)).length, 1);
});

test('an item with only a guid is stored and keyed by it', async () => {
  const { db, feedId } = await setup();
  await store.upsertItems(db, feedId, [item({ url: '', guid: 'tag:80.lv,2026:42', title: 'No link' })], NOW);
  await store.upsertItems(db, feedId, [item({ url: '', guid: 'tag:80.lv,2026:42', title: 'No link' })], NOW);
  const items = await store.listItems(db, { state: 'unread' });
  assert.equal(items.length, 1);
  assert.equal(items[0].url, '');
});

test('saving keeps a note and survives removal of the feed', async () => {
  const { db, feedId } = await setup();
  await store.upsertItems(db, feedId, [item({ url: 'https://80.lv/a' }), item({ url: 'https://80.lv/b' })], NOW);
  const [a] = await store.listItems(db, { state: 'unread' });
  await store.saveItem(db, a.id, 'look at the shader', NOW);
  await store.removeFeed(db, feedId);

  const saved = await store.listItems(db, { state: 'saved' });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].note, 'look at the shader');
  assert.equal(saved[0].feedId, null);
  assert.equal((await store.listItems(db, { state: 'unread' })).length, 0);

  await store.unsaveItem(db, a.id);
  assert.equal((await store.listItems(db, { state: 'saved' })).length, 0);
});

test('prune drops unread unsaved items older than 60 days and keeps saved ones', async () => {
  const { db, feedId } = await setup();
  const old = new Date(NOW.getTime() - 61 * DAY).toISOString();
  const back = new Date(NOW.getTime() - 60 * DAY);
  await store.upsertItems(db, feedId, [item({ url: 'https://80.lv/old', published: old }), item({ url: 'https://80.lv/saved', published: old })], back);
  await store.upsertItems(db, feedId, [item({ url: 'https://80.lv/new' })], NOW);
  const saved = (await store.listItems(db, { state: 'unread' })).find((i) => i.url.endsWith('saved'));
  await store.saveItem(db, saved.id, null, NOW);
  await store.prune(db, NOW);
  const urls = [...new Set([...(await store.listItems(db, { state: 'unread' })), ...(await store.listItems(db, { state: 'saved' }))].map((i) => i.url))];
  assert.deepEqual(urls.sort(), ['https://80.lv/new', 'https://80.lv/saved']);
});

test('items published more than 60 days ago are not inserted, so pruned items never return as unread', async () => {
  const { db, feedId } = await setup();
  const old = new Date(NOW.getTime() - 61 * DAY).toISOString();
  assert.deepEqual(await store.upsertItems(db, feedId, [item({ url: 'https://80.lv/old', published: old }), item({ url: 'https://80.lv/missing-date', published: null })], NOW), { inserted: 1 });
  assert.deepEqual((await store.listItems(db, { state: 'unread' })).map((i) => [i.url, i.published]), [['https://80.lv/missing-date', NOW.toISOString()]]);
});

test('feeds record fetch status', async () => {
  const { db, feedId } = await setup();
  await store.setFeedStatus(db, feedId, { error: 'HTTP 403', fetchedAt: NOW });
  const [feed] = await store.listFeeds(db);
  assert.equal(feed.lastError, 'HTTP 403');
  assert.equal(feed.lastFetched, NOW.toISOString());
  await store.setFeedStatus(db, feedId, { error: null, fetchedAt: NOW });
  assert.equal((await store.listFeeds(db))[0].lastError, null);
});

test('80 Level items need media until scraped', async () => {
  const { db, feedId } = await setup();
  const other = await store.addFeed(db, { title: 'VGC', url: 'https://vgc/feed', siteUrl: '' });
  await store.upsertItems(db, feedId, [item()], NOW);
  await store.upsertItems(db, other, [item({ url: 'https://vgc/a' })], NOW);
  const pending = await store.itemsNeedingMedia(db, 20);
  assert.deepEqual(pending.map((i) => i.url), ['https://80.lv/articles/x/']);
  await store.setMedia(db, pending[0].id, ['https://cdn.80.lv/demo.gif']);
  assert.equal((await store.itemsNeedingMedia(db, 20)).length, 0);
  assert.deepEqual((await store.listItems(db, { state: 'unread' })).find((i) => i.id === pending[0].id).media, ['https://cdn.80.lv/demo.gif']);
});

test('digests are stored newest first', async () => {
  const { db } = await setup();
  await store.addDigest(db, [1, 2], '# one', new Date('2026-12-16T00:00:00Z'));
  const id = await store.addDigest(db, [3], '# two', NOW);
  const digests = await store.listDigests(db);
  assert.deepEqual(digests[0], { id, created: NOW.toISOString(), itemIds: [3], markdown: '# two' });
  assert.equal(digests.length, 2);
});
