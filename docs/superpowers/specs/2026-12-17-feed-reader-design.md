---
created_by: Claude (claude-opus-5-5)
date: 2026-12-17
---

# Feed Reader Design

## Intent

A personal catch-up reader for game-dev and games-industry news. It pulls the user's RSS sources into one place, never shows an item twice once it has been read, keeps saved articles for later reference, and writes an AI digest of everything unread on demand. The user reads on both PC and phone, so read and saved state is shared between devices.

Feeder, the reader it replaces, showed almost no media for 80 Level articles, whose GIFs and video clips are the main reason to read them. This app shows that media inline.

## Goals

- One feed of items from all sources, newest first, filterable by source.
- An item is read once it is opened or scrolled past. Read items never reappear on any device, even if a feed re-publishes them with a new date.
- Undo for the last mark-read, and a Read tab to find read items again.
- Save an item. A saved item keeps its title, text, media URLs, and link after the feed drops it. It has an optional note and can be exported as Markdown.
- 80 Level items show every image, GIF, and embedded video from the article page.
- A Summarize button writes a digest of all unread items, grouped by theme, with links to each item. Opening the digest marks its items read. Past digests are kept.
- Feeds are checked hourly, so items from high-volume sources (80 Level keeps only 10 items in its feed) are not lost while the user is away.
- Add and remove feeds in the app, and import OPML.

## Non-goals

- Sharing or sending newsletters to others.
- Merging the same story from several outlets into one entry.
- Full-text scraping of sources other than 80 Level.
- Multiple users.

## Anti-goals

- Seeing an already-read item again.
- The Claude API key in the browser, in the repo, or anywhere public.
- Anyone without the passphrase reading or changing the user's state, or spending their API credit.

## Approaches considered

| Approach | Trade-off | Outcome |
|----------|-----------|---------|
| web-apps page + scheduled Cloudflare Worker that fetches, stores, and serves items | Needs a Cloudflare account and a deploy step; no gaps, nothing runs on the PC, works on phone | Picked |
| web-apps page + proxy-only Worker, fetching when the page opens | Simpler, stateless, but loses 80 Level items after a day or two away | Rejected |
| Local Node server with SQLite | No cloud account, but only fetches while running; PC only | Rejected |

A purely client-side page is not possible: of the 8 feeds, only Game Developer sends CORS headers, and Reddit rejects non-browser requests.

## Architecture

- **Page:** `apps/feed-reader/` in web-apps, plain HTML, CSS, and ES modules, no build step, following the repo's Default Stack and logo rules. It holds the Worker URL and passphrase in localStorage and caches the item list in IndexedDB for fast start-up.
- **Worker:** `apps/feed-reader/tools/worker/`, deployed with Wrangler. `tools/` is kept out of the Pages build. Storage is Cloudflare D1.
- **Cron:** hourly. It fetches each feed, parses RSS 2.0 and Atom, and upserts items. For new 80 Level items it fetches the article page, reads the embedded `__NEXT_DATA__` JSON, and stores the image, GIF, and video URLs plus YouTube embed IDs.
- **Auth:** every API call carries a bearer passphrase compared with a Worker secret. CORS allows only the Pages origin, the PR preview origin, and localhost.
- **Claude:** the API key is a Worker secret. `POST /digest` sends the unread items (title, source, summary text, link) to Claude and stores the result. Model: the latest Sonnet at build time, checked against the claude-api reference.

## Digests without API credits (amendment, 2026-12-17)

The user is on a Claude Pro plan, which includes no API credits, so digests can be written by Claude through the plan while the API path stays for later.

- `GET /config` reports `{claudeApi: boolean}`; the page shows the API Summarize button only when the Worker has `ANTHROPIC_API_KEY`. `POST /digest` without a key returns 503 with a clear message.
- `GET /digest/prompt` returns `{prompt, itemIds}` for the newest 200 unread items, the same prompt the API path sends.
- `POST /digests` with `{markdown, itemIds}` stores a digest written elsewhere.
- Page: Copy for Claude copies the prompt; a paste box saves Claude's answer as a digest and marks its items read. The pending item ids survive a reload, so the user can switch to the Claude app on a phone.
- Claude Code: a `/feed-digest` project skill runs `apps/feed-reader/tools/digest/feed-digest.mjs` to fetch the prompt, has the session write the digest, and saves it back. Worker URL and passphrase come from a git-ignored `.env` beside the script.

## Data (D1)

- `feeds`: id, title, url, site_url, enabled, last_fetched, last_error.
- `items`: id, feed_id, guid, url, title, author, published, summary_html, media_json, read_at, saved_at, note. Dedup key: canonical URL (scheme, `www.`, trailing slash, and `utm_*` stripped), falling back to guid. A re-published item matches its existing row and keeps its `read_at`.
- `digests`: id, created, item_ids, markdown.
- Unread, unsaved items older than 60 days are pruned. Saved items are never pruned.

## API

`GET /items?state=unread|read|saved&feed=`, `POST /items/read` (ids, or `undo`), `POST /items/:id/save` (with note), `DELETE /items/:id/save`, `GET|POST|DELETE /feeds`, `POST /feeds/import` (OPML), `POST /refresh` (manual fetch now), `GET /digests`, `POST /digest`.

## Initial feeds

From the user's Feeder export: IGN PC (FetchRSS), Game Developer, VGC News, r/Unity3D top weekly, r/gamedev top weekly, GDC YouTube, itch.io posts (FetchRSS), Catlike Coding, 80 Level `/feed`. Dropped: the empty "Game Dev" folder entry and `80.lv/articles/gamedev,tech` (a web page, covered by `/feed`).

## Risks

- Reddit may block requests from Cloudflare IPs. The first check is a test fetch from a deployed Worker. If blocked, the fallback is Reddit's JSON endpoint with a descriptive User-Agent; if that fails too, those two feeds are reported as erroring in the app and handled in a follow-up.
- 80 Level page structure can change. Scraping failures fall back to the feed's cover thumbnail and are logged on the feed row.

## Design direction

Palettes: P1 Arcade night for dark mode, P3 Cool slate for light mode, switched by a header toggle that starts from the OS preference and is remembered per device in localStorage.

| Role | P1 dark | P3 light |
|------|---------|----------|
| Background | `#14161B` | `#EEF1F5` |
| Surface | `#1E2129` | `#FFFFFF` |
| Text | `#E8E6E3` | `#1B2330` |
| Muted | `#9AA0AA` | `#5E6A7D` |
| Accent | `#7CC4FA` | `#5B5BD6` |
| Saved | `#F5B841` | `#2E8B57` |

Layout: C, digest-first list. Header with sources drawer button, title, refresh, theme toggle and settings. Tabs Unread, Saved, Read, Digests. The Unread tab opens with the latest digest panel and a Summarize button above compact rows (thumbnail, title, source and age) that expand in place to show the summary, media, and actions. Sources live in a slide-out drawer. Logo bottom-right.

## Left to the builder

D1 schema details and indexes, the digest prompt wording and theme grouping, HTML sanitising of feed content, scroll-past detection thresholds, and Worker tests.
