// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Hourly refresh: fetch feeds, store new items, scrape 80 Level media, prune.

import { parseFeed } from './parse.js';
import { extractMedia } from './eightylevel.js';
import { SEED_FEEDS } from './seed.js';
import * as store from './store.js';

const FETCH_TIMEOUT_MS = 10_000;
const MAX_ARTICLE_PAGES = 20;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
};

async function fetchText(fetchFn, url) {
  const response = await fetchFn(url, { headers: HEADERS, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function refreshFeed(env, fetchFn, feed, now) {
  try {
    const { inserted } = await store.upsertItems(env.DB, feed.id, parseFeed(await fetchText(fetchFn, feed.url)), now);
    await store.setFeedStatus(env.DB, feed.id, { error: null, fetchedAt: now });
    return { inserted, error: null };
  } catch (error) {
    await store.setFeedStatus(env.DB, feed.id, { error: error.message, fetchedAt: now });
    return { inserted: 0, error: `${feed.title}: ${error.message}` };
  }
}

async function scrapeMedia(env, fetchFn, item) {
  try {
    const { images, videos, youtube } = extractMedia(await fetchText(fetchFn, item.url));
    const media = [...images, ...videos, ...youtube.map((id) => `https://www.youtube.com/watch?v=${id}`)];
    await store.setMedia(env.DB, item.id, media.length > 0 ? media : item.media);
  } catch {
    await store.setMedia(env.DB, item.id, item.media);
  }
}

/**
 * Refreshes every enabled feed, seeding the defaults on first run. One failing feed never stops the others.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export async function refreshAll(env, fetchFn, now) {
  let feeds = await store.listFeeds(env.DB);
  if (feeds.length === 0) {
    for (const feed of SEED_FEEDS) await store.addFeed(env.DB, feed);
    feeds = await store.listFeeds(env.DB);
  }
  const enabled = feeds.filter((f) => f.enabled);
  const results = await Promise.all(enabled.map((feed) => refreshFeed(env, fetchFn, feed, now)));
  for (const item of await store.itemsNeedingMedia(env.DB, MAX_ARTICLE_PAGES)) await scrapeMedia(env, fetchFn, item);
  await store.prune(env.DB, now);
  return {
    feeds: enabled.length,
    inserted: results.reduce((sum, r) => sum + r.inserted, 0),
    errors: results.map((r) => r.error).filter(Boolean),
  };
}
