// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTestDb } from './d1-shim.js';
import { refreshAll } from '../src/fetcher.js';
import { extractMedia } from '../src/eightylevel.js';
import { parseOpml } from '../src/opml.js';
import { SEED_FEEDS } from '../src/seed.js';
import { createWorker } from '../src/index.js';
import * as store from '../src/store.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const NOW = new Date('2026-12-17T13:00:00Z');

function stubFetch(routes) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push({ url: String(url), headers: new Headers(init.headers) });
    const handler = routes[String(url)];
    if (!handler) return new Response('missing', { status: 404 });
    return handler();
  };
  return { fetchFn, calls };
}

test('extractMedia returns full-size article images and YouTube ids', () => {
  const media = extractMedia(fixture('80lv-article.html'));
  assert.deepEqual(media.images, [
    'https://cdn.80.lv/api/upload/content/ef/6b23c7f607ee0.jpg',
    'https://cdn.80.lv/api/upload/content/0c/6b23c29cb00e4.jpg',
    'https://cdn.80.lv/api/upload/content/05/6b23c2a6a5123.jpg',
    'https://cdn.80.lv/api/upload/content/0f/6b23c2bdaad86.jpg',
    'https://cdn.80.lv/api/upload/content/0f/6b23c2c385539.jpg',
  ]);
  assert.deepEqual(media.youtube, ['-qJq9C5V9iM']);
});

test('extractMedia keeps GIFs and skips "keep reading" thumbnails', () => {
  const media = extractMedia(fixture('80lv-article-gifs.html'));
  assert.equal(media.images.length, 10);
  assert.equal(media.images[0], 'https://cdn.80.lv/api/upload/content/4e/6b074b5309f05.gif');
  assert.equal(media.images.filter((u) => u.endsWith('.gif')).length, 7);
  assert.ok(media.images.every((u) => u.includes('/api/upload/content/') && !u.includes('/images/')));
});

test('extractMedia returns empty lists for a page without article data', () => {
  assert.deepEqual(extractMedia('<html></html>'), { images: [], videos: [], youtube: [] });
});

test('parseOpml returns the Feeder feeds and skips the empty folder entry', () => {
  const feeds = parseOpml(fixture('feeder.opml'));
  assert.equal(feeds.length, 10);
  assert.ok(!feeds.some((f) => f.title === 'Game Dev'));
  assert.deepEqual(feeds[1], { title: 'Game Developer', url: 'https://www.gamedeveloper.com/rss.xml', siteUrl: 'https://www.gamedeveloper.com' });
  assert.equal(feeds[0].title, 'PC Games, Wikis, Cheats, Walkthroughs, News, Reviews & Videos [Popular] - IGN');
});

test('refreshAll keeps going when one feed throws and another is blocked', async () => {
  const db = createTestDb();
  await store.addFeed(db, { title: '80 Level', url: 'https://80.lv/feed' });
  const reddit = await store.addFeed(db, { title: 'r/gamedev', url: 'https://reddit/rss' });
  const broken = await store.addFeed(db, { title: 'Broken', url: 'https://broken/rss' });
  const { fetchFn, calls } = stubFetch({
    'https://80.lv/feed': () => new Response(fixture('80lv.rss')),
    'https://reddit/rss': () => new Response('Blocked', { status: 403 }),
    'https://broken/rss': () => { throw new Error('network down'); },
  });

  const result = await refreshAll({ DB: db }, fetchFn, NOW);

  assert.equal(result.feeds, 3);
  assert.equal(result.inserted, 10);
  assert.deepEqual(result.errors.sort(), ['Broken: network down', 'r/gamedev: HTTP 403']);
  const feeds = Object.fromEntries((await store.listFeeds(db)).map((f) => [f.id, f]));
  assert.equal(feeds[reddit].lastError, 'HTTP 403');
  assert.equal(feeds[broken].lastError, 'network down');
  assert.match(calls[0].headers.get('User-Agent'), /Mozilla/);
});

test('refreshAll scrapes 80 Level media for new items, at most 20 pages per run', async () => {
  const db = createTestDb();
  await store.addFeed(db, { title: '80 Level', url: 'https://80.lv/feed' });
  const venba = 'https://80.lv/articles/venba-developer-shows-perspective-switching-mechanic-in-its-new-game-veera/';
  const { fetchFn, calls } = stubFetch({
    'https://80.lv/feed': () => new Response(fixture('80lv.rss')),
    [venba]: () => new Response(fixture('80lv-article.html')),
  });

  await refreshAll({ DB: db }, fetchFn, NOW);

  assert.equal(calls.filter((c) => c.url.startsWith('https://80.lv/articles/')).length, 10);
  const item = (await store.listItems(db, { state: 'unread' })).find((i) => i.url === venba);
  assert.equal(item.media[0], 'https://cdn.80.lv/api/upload/content/ef/6b23c7f607ee0.jpg');
  assert.ok(item.media.includes('https://www.youtube.com/watch?v=-qJq9C5V9iM'));
  const failed = (await store.listItems(db, { state: 'unread' })).find((i) => i.url !== venba);
  assert.equal(failed.media.length, 1, 'a failed scrape keeps the feed cover');
  assert.equal((await store.itemsNeedingMedia(db, 50)).length, 9, 'failed scrapes are retried');
  assert.match((await store.listFeeds(db))[0].lastError, /^80 Level media: HTTP 404/);
});

test('refreshAll stops retrying an 80 Level page after three failed scrapes', async () => {
  const db = createTestDb();
  await store.addFeed(db, { title: '80 Level', url: 'https://80.lv/feed' });
  const { fetchFn, calls } = stubFetch({ 'https://80.lv/feed': () => new Response(fixture('80lv.rss')) });
  for (let run = 0; run < 3; run++) await refreshAll({ DB: db }, fetchFn, NOW);
  assert.equal(calls.filter((c) => c.url.startsWith('https://80.lv/articles/')).length, 30);
  assert.equal((await store.itemsNeedingMedia(db, 50)).length, 0);
  await refreshAll({ DB: db }, fetchFn, NOW);
  assert.equal(calls.filter((c) => c.url.startsWith('https://80.lv/articles/')).length, 30);
  assert.ok((await store.listItems(db, { state: 'unread' })).every((i) => i.media.length === 1), 'every item keeps its cover');
});

test('refreshAll does not bring the default feeds back once the database is in use', async () => {
  const db = createTestDb();
  const feedId = await store.addFeed(db, { title: 'Mine', url: 'https://mine/feed' });
  await store.upsertItems(db, feedId, [{ url: 'https://mine/a', title: 'a', published: NOW.toISOString(), media: [] }], NOW);
  const [item] = await store.listItems(db, { state: 'unread' });
  await store.markRead(db, [item.id], NOW);
  await store.removeFeed(db, feedId);
  const { fetchFn } = stubFetch({});
  const result = await refreshAll({ DB: db }, fetchFn, NOW);
  assert.equal(result.feeds, 0);
  assert.equal((await store.listFeeds(db)).length, 0);
});

test('refreshAll rejects a feed larger than 5 MB', async () => {
  const db = createTestDb();
  await store.addFeed(db, { title: 'Huge', url: 'https://huge/feed' });
  const { fetchFn } = stubFetch({ 'https://huge/feed': () => new Response(`<rss><channel>${'x'.repeat(5_000_001)}</channel></rss>`) });
  const result = await refreshAll({ DB: db }, fetchFn, NOW);
  assert.deepEqual(result.errors, ['Huge: feed larger than 5 MB']);
});

test('refreshAll seeds the default feeds when there are none', async () => {
  const db = createTestDb();
  const { fetchFn } = stubFetch({});
  const result = await refreshAll({ DB: db }, fetchFn, NOW);
  assert.equal(result.feeds, SEED_FEEDS.length);
  assert.equal(SEED_FEEDS.length, 7);
  assert.equal((await store.listFeeds(db)).length, 7);
});

test('default feeds avoid sources that block Cloudflare', () => {
  assert.ok(!SEED_FEEDS.some((f) => f.url.includes('reddit.com')), 'Reddit blocks Worker fetches');
  const vgc = SEED_FEEDS.find((f) => f.title === 'VGC News');
  assert.ok(vgc, 'VGC News is seeded');
  assert.ok(vgc.url.startsWith('https://news.google.com/rss/search?q=site:videogameschronicle.com'), 'VGC comes through Google News');
});

test('POST /feeds/import adds new OPML feeds and skips known ones; POST /refresh runs a fetch', async () => {
  const env = { DB: createTestDb(), PASSPHRASE: 'p' };
  await store.addFeed(env.DB, { title: 'Game Developer', url: 'https://www.gamedeveloper.com/rss.xml' });
  const { fetchFn } = stubFetch({});
  const worker = createWorker({ fetchFn, now: () => NOW });
  const call = (path, body, type) => worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Authorization: 'Bearer p', 'Content-Type': type }, body }), env);

  const imported = await (await call('/feeds/import', fixture('feeder.opml'), 'text/xml')).json();
  assert.equal(imported.added, 9);
  assert.equal((await store.listFeeds(env.DB)).length, 10);

  const refreshed = await (await call('/refresh', '{}', 'application/json')).json();
  assert.equal(refreshed.feeds, 10);
  assert.equal(refreshed.errors.length, 10);

  const duplicate = await call('/feeds', JSON.stringify({ url: 'https://www.gamedeveloper.com/rss.xml' }), 'application/json');
  assert.equal(duplicate.status, 409);
});
