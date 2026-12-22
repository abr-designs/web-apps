-- Created by Claude (claude-opus-5-5)
-- Date: 2026-12-17

CREATE TABLE IF NOT EXISTS feeds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  site_url TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_fetched TEXT,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feed_id INTEGER REFERENCES feeds(id),
  guid TEXT,
  url TEXT NOT NULL,
  canon_url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  author TEXT,
  published TEXT NOT NULL,
  summary_html TEXT,
  media_json TEXT NOT NULL DEFAULT '[]',
  media_scraped INTEGER NOT NULL DEFAULT 0,
  media_attempts INTEGER NOT NULL DEFAULT 0,
  read_at TEXT,
  read_batch INTEGER,
  saved_at TEXT,
  note TEXT
);

CREATE INDEX IF NOT EXISTS items_unread ON items (read_at, published);
CREATE INDEX IF NOT EXISTS items_saved ON items (saved_at);
CREATE INDEX IF NOT EXISTS items_feed ON items (feed_id);

CREATE TABLE IF NOT EXISTS digests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created TEXT NOT NULL,
  item_ids TEXT NOT NULL,
  markdown TEXT NOT NULL
);
