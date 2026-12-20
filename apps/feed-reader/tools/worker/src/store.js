// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// D1 data access for feeds, items and digests.

import { canonicalUrl } from './parse.js';

const RETENTION_MS = 60 * 24 * 60 * 60 * 1000;

const ITEM_COLUMNS = `items.id, items.feed_id, feeds.title AS feed_title, items.url, items.title, items.author,
  items.published, items.summary_html, items.media_json, items.read_at, items.saved_at, items.note`;

const STATE_QUERIES = {
  unread: 'items.read_at IS NULL AND items.feed_id IS NOT NULL ORDER BY items.published DESC',
  read: 'items.read_at IS NOT NULL ORDER BY items.read_at DESC, items.published DESC',
  saved: 'items.saved_at IS NOT NULL ORDER BY items.saved_at DESC',
};

function toItem(row) {
  return {
    id: row.id,
    feedId: row.feed_id,
    feedTitle: row.feed_title ?? null,
    url: row.url,
    title: row.title,
    author: row.author,
    published: row.published,
    summaryHtml: row.summary_html,
    media: JSON.parse(row.media_json),
    readAt: row.read_at,
    savedAt: row.saved_at,
    note: row.note,
  };
}

// D1 accepts at most 100 bound parameters per statement; id lists are split to stay under it.
const MAX_IDS_PER_STATEMENT = 98;

function chunks(values, size) {
  const out = [];
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size));
  return out;
}

function toFeed(row) {
  return { id: row.id, title: row.title, url: row.url, siteUrl: row.site_url, lastFetched: row.last_fetched, lastError: row.last_error };
}

/** Adds a feed and returns its id, or null when the URL is already stored. @created Claude (claude-opus-5-5), 2026-12-17 */
export async function addFeed(db, { title, url, siteUrl = '' }) {
  const result = await db.prepare('INSERT INTO feeds (title, url, site_url) VALUES (?, ?, ?) ON CONFLICT(url) DO NOTHING').bind(title, url, siteUrl).run();
  return result.meta.changes > 0 ? result.meta.last_row_id : null;
}

/** True when the database holds no feeds, items or digests, which is the only time the default feeds are added. @created Claude (claude-opus-5-5), 2026-12-18 */
export async function isFresh(db) {
  const row = await db.prepare('SELECT (SELECT COUNT(*) FROM feeds) + (SELECT COUNT(*) FROM items) + (SELECT COUNT(*) FROM digests) AS total').first();
  return row.total === 0;
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function listFeeds(db) {
  const { results } = await db.prepare('SELECT * FROM feeds ORDER BY title COLLATE NOCASE').all();
  return results.map(toFeed);
}

/** Deletes a feed and its unread unsaved items; read and saved items stay with no feed, so re-adding the feed keeps them read. @created Claude (claude-opus-5-5), 2026-12-17 */
export async function removeFeed(db, id) {
  await db.batch([
    db.prepare('DELETE FROM items WHERE feed_id = ? AND saved_at IS NULL AND read_at IS NULL').bind(id),
    db.prepare('UPDATE items SET feed_id = NULL WHERE feed_id = ?').bind(id),
    db.prepare('DELETE FROM feeds WHERE id = ?').bind(id),
  ]);
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function setFeedStatus(db, id, { error, fetchedAt }) {
  await db.prepare('UPDATE feeds SET last_error = ?, last_fetched = ? WHERE id = ?').bind(error ?? null, fetchedAt.toISOString(), id).run();
}

/**
 * Inserts new items, matching existing rows by canonical URL so read and saved state survive re-publishing.
 * Items published before the retention window are skipped, so pruned items never come back as unread.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export async function upsertItems(db, feedId, items, now) {
  const cutoff = new Date(now.getTime() - RETENTION_MS).toISOString();
  const statements = items
    .filter((item) => item.url || item.guid)
    .map((item) => ({ ...item, published: item.published ?? now.toISOString() }))
    .filter((item) => item.published >= cutoff)
    .map((item) =>
      db
        .prepare(
          `INSERT INTO items (feed_id, guid, url, canon_url, title, author, published, summary_html, media_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(canon_url) DO NOTHING`,
        )
        .bind(feedId, item.guid ?? null, item.url ?? '', canonicalUrl(item.url || item.guid), item.title || item.url || item.guid, item.author || null, item.published, item.summaryHtml || null, JSON.stringify(item.media ?? [])),
    );
  if (statements.length === 0) return { inserted: 0 };
  const results = await db.batch(statements);
  return { inserted: results.reduce((sum, r) => sum + r.meta.changes, 0) };
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function listItems(db, { state, feedId, limit = 200 }) {
  const where = STATE_QUERIES[state];
  if (!where) throw new Error(`unknown state ${state}`);
  const feedFilter = feedId ? 'items.feed_id = ? AND ' : '';
  const sql = `SELECT ${ITEM_COLUMNS} FROM items LEFT JOIN feeds ON feeds.id = items.feed_id WHERE ${feedFilter}${where} LIMIT ?`;
  const args = feedId ? [feedId, limit] : [limit];
  const { results } = await db.prepare(sql).bind(...args).all();
  return results.map(toItem);
}

/** @created Claude (claude-opus-5-5), 2026-12-20 */
export async function itemsByIds(db, ids) {
  const found = [];
  for (const chunk of chunks(ids, MAX_IDS_PER_STATEMENT)) {
    const { results } = await db.prepare(`SELECT ${ITEM_COLUMNS} FROM items LEFT JOIN feeds ON feeds.id = items.feed_id WHERE items.id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all();
    found.push(...results.map(toItem));
  }
  return found;
}

// A batch id is the second it was made plus 20 random bits, so batches from two devices never share an id.
function newBatchId(now) {
  return Math.floor(now.getTime() / 1000) * 1_048_576 + crypto.getRandomValues(new Uint32Array(1))[0] % 1_048_576;
}

/** Marks unread items read as one batch and returns its id, so undo can restore exactly this call. Returns null when every item was already read. @created Claude (claude-opus-5-5), 2026-12-17 */
export async function markRead(db, ids, now) {
  if (ids.length === 0) return null;
  const batch = newBatchId(now);
  const readAt = now.toISOString();
  const results = await db.batch(
    chunks(ids, MAX_IDS_PER_STATEMENT).map((chunk) =>
      db.prepare(`UPDATE items SET read_at = ?, read_batch = ? WHERE read_at IS NULL AND id IN (${chunk.map(() => '?').join(',')})`).bind(readAt, batch, ...chunk),
    ),
  );
  return results.some((r) => r.meta.changes > 0) ? batch : null;
}

/** Restores the items of one mark-read batch to unread and returns their ids. @created Claude (claude-opus-5-5), 2026-12-18 */
export async function undoRead(db, batch) {
  const { results } = await db.prepare('UPDATE items SET read_at = NULL, read_batch = NULL WHERE read_batch = ? RETURNING id').bind(batch).all();
  return results.map((r) => r.id).sort((a, b) => a - b);
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function saveItem(db, id, note, now) {
  await db.prepare('UPDATE items SET saved_at = COALESCE(saved_at, ?), note = ? WHERE id = ?').bind(now.toISOString(), note ?? null, id).run();
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function unsaveItem(db, id) {
  await db.prepare('UPDATE items SET saved_at = NULL, note = NULL WHERE id = ?').bind(id).run();
  await db.prepare('DELETE FROM items WHERE id = ? AND feed_id IS NULL').bind(id).run();
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function prune(db, now) {
  const cutoff = new Date(now.getTime() - RETENTION_MS).toISOString();
  await db.prepare('DELETE FROM items WHERE read_at IS NULL AND saved_at IS NULL AND published < ?').bind(cutoff).run();
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function itemsNeedingMedia(db, limit) {
  const { results } = await db
    .prepare(`SELECT ${ITEM_COLUMNS} FROM items LEFT JOIN feeds ON feeds.id = items.feed_id WHERE items.media_scraped = 0 AND items.canon_url LIKE 'https://80.lv/%' ORDER BY items.published ASC LIMIT ?`)
    .bind(limit)
    .all();
  return results.map(toItem);
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function setMedia(db, id, media) {
  await db.prepare('UPDATE items SET media_json = ?, media_scraped = 1 WHERE id = ?').bind(JSON.stringify(media), id).run();
}

/** Counts a failed media scrape and stops retrying the item, keeping its feed cover, after maxAttempts. @created Claude (claude-opus-5-5), 2026-12-18 */
export async function recordMediaFailure(db, id, maxAttempts) {
  await db
    .prepare('UPDATE items SET media_attempts = media_attempts + 1, media_scraped = CASE WHEN media_attempts + 1 >= ? THEN 1 ELSE 0 END WHERE id = ?')
    .bind(maxAttempts, id)
    .run();
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function addDigest(db, itemIds, markdown, now) {
  const result = await db.prepare('INSERT INTO digests (created, item_ids, markdown) VALUES (?, ?, ?)').bind(now.toISOString(), JSON.stringify(itemIds), markdown).run();
  return result.meta.last_row_id;
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function listDigests(db, limit = 50) {
  const { results } = await db.prepare('SELECT * FROM digests ORDER BY created DESC LIMIT ?').bind(limit).all();
  return results.map((row) => ({ id: row.id, created: row.created, itemIds: JSON.parse(row.item_ids), markdown: row.markdown }));
}
