---
created_by: Claude (claude-opus-5-5)
date: 2026-12-17
---

# Feed Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A personal RSS catch-up reader at `apps/feed-reader/` backed by a scheduled Cloudflare Worker, with synced read and saved state, inline 80 Level media, and on-demand Claude digests.

**Architecture:** A Cloudflare Worker (`apps/feed-reader/tools/worker/`) fetches feeds hourly into D1, scrapes 80 Level article media, and serves a passphrase-protected JSON API that also calls Claude for digests. The static page (`apps/feed-reader/`) is plain HTML/CSS/ES modules that reads and writes through that API.

**Tech Stack:** Cloudflare Workers + D1 + Cron Triggers, Wrangler (dev dependency of the worker folder only), plain JS ES modules, `node --test` with `node:sqlite` (Node 24) as a D1 stand-in.

**Spec:** `docs/superpowers/specs/2026-12-17-feed-reader-design.md`

## Global Constraints

- No em dashes in any file. No hard-wrapped prose in Markdown.
- Every generated file gets the attribution header from `~/.claude/templates/code-attribution.md` (model `claude-opus-5-5`, date 2026-12-17).
- Page follows web-apps Default Stack: plain HTML, CSS, ES modules, no build step, no runtime dependencies.
- Every page has the two logo lines (`<link rel="stylesheet" href="logo/logo.css">` in head, `<img class="app-logo" src="logo/senor_claude.png" alt="">` first in body); run `node scripts/sync-logo.mjs` after creating the app.
- The Claude API key exists only as Worker secret `ANTHROPIC_API_KEY`. The passphrase exists only as Worker secret `PASSPHRASE` and in each device's localStorage key `feedReader.passphrase`.
- CORS allow-list: `https://abr-designs.github.io`, `http://localhost:8080`, `http://127.0.0.1:8080`. Every other origin gets no CORS headers.
- Cron: `0 * * * *`. One invocation stays under 50 subrequests (Workers free plan): feeds first, then at most 20 80 Level article pages, oldest unscraped first.
- Claude call (as built): the `@anthropic-ai/sdk` client, model `claude-opus-5-5`, `max_tokens: 16000`, beta `server-side-fallback-2026-07-01` with `fallbacks: 'default'`.
- Prune: unread, unsaved items older than 60 days. Saved items are never pruned.
- Seed feeds: IGN PC `https://fetchrss.com/feed/1w4GygFueDII1w4H3M4CWC6U.rss`, Game Developer `https://www.gamedeveloper.com/rss.xml`, VGC through Google News `https://news.google.com/rss/search?q=site:videogameschronicle.com&hl=en-US&gl=US&ceid=US:en` (VGC's own feed and Reddit refuse Cloudflare requests; Reddit was dropped), GDC `https://www.youtube.com/feeds/videos.xml?channel_id=UC0JB7TSe49lg56u6qH8y_MQ`, itch.io posts `https://fetchrss.com/feed/1w4GygFueDII1w51MB68hApX.rss`, Catlike Coding `https://catlikecoding.com/unity/tutorials/feed.atom`, 80 Level `https://80.lv/feed`.

## Review Focus

- A feed that times out, returns HTML, or 403s (Reddit): the other feeds still update and the feed row records `last_error`; the page shows the error on that source. Test in Task 4.
- The same article re-published with a new date, `www.`, trailing slash, or `utm_*` params: it matches the existing row and stays read. Test in Task 2.
- Feed HTML containing `<script>`, `onerror=`, or `javascript:` links: rendered inert in the page. Test in Task 7.
- A digest request with zero unread items, or more than 200: zero returns 400 `{"error":"nothing unread"}` without calling Claude; more than 200 sends the newest 200. Test in Task 5.
- A wrong or missing passphrase: every API route returns 401 and the page shows the passphrase prompt again. Test in Task 3 and Task 7.

---

### Task 1: Feed parsing and URL canonicalisation

**Files:**
- Create: `apps/feed-reader/tools/worker/src/parse.js`
- Create: `apps/feed-reader/tools/worker/package.json` (`"type": "module"`, devDependency `wrangler`, script `"test": "node --test tests/"`)
- Test: `apps/feed-reader/tools/worker/tests/parse.test.js`, fixtures in `tests/fixtures/` (trimmed copies of 80 Level RSS, Catlike Atom, YouTube Atom)

**Interfaces:**
- Produces: `parseFeed(xml: string) -> Array<{guid, url, title, author, published: ISOString, summaryHtml, media: string[]}>` and `canonicalUrl(url: string) -> string`.

- [ ] **Step 1: Write failing tests**: `parseFeed` on each fixture returns the fixture's item count with title, url and published set; 80 Level items carry the `media:thumbnail` URL in `media`; YouTube items carry the video URL. `canonicalUrl('https://www.80.lv/articles/x/?utm_source=a&id=2')` equals `canonicalUrl('http://80.lv/articles/x?id=2')`. `parseFeed('<html>')` throws `Error('not a feed')`.
- [ ] **Step 2: Run `npm test` in the worker folder.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement** with a small regex/state tokenizer (Workers have no DOMParser): handle RSS 2.0 `<item>`, Atom `<entry>`, CDATA, entity decoding, `content:encoded` preferred over `description`. `canonicalUrl` lowercases host, strips `www.`, forces https, drops trailing slash, fragment and `utm_*` params.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 2: D1 schema and item store

**Files:**
- Create: `apps/feed-reader/tools/worker/schema.sql`, `src/store.js`
- Test: `tests/store.test.js`, `tests/d1-shim.js` (wraps `node:sqlite` `DatabaseSync` in D1's `prepare().bind().all()/first()/run()` and `batch()` API)

**Interfaces:**
- Consumes: `canonicalUrl` (Task 1).
- Produces: `upsertItems(db, feedId, items) -> {inserted: number}`, `listItems(db, {state: 'unread'|'read'|'saved', feedId?, limit=200}) -> Item[]`, `markRead(db, ids: number[], now) -> batch: number`, `undoRead(db, batch) -> number[]`, `saveItem(db, id, note?)`, `unsaveItem(db, id)`, `prune(db, now: Date)`, `listFeeds/addFeed/removeFeed/setFeedStatus(db, ...)`, `addDigest(db, itemIds, markdown) -> id`, `listDigests(db)`, `itemsNeedingMedia(db, limit) -> Item[]`, `setMedia(db, id, media: string[])`.
- Schema per spec Data section, plus `items.canon_url UNIQUE`, `items.read_batch` (integer, for undo), `items.media_scraped` (0/1).

- [ ] **Step 1: Write failing tests**: re-upserting an item whose URL differs only by `www.`/`utm_*`/date keeps one row and its `read_at`; `undoRead` clears only the batch it names, and 250 ids mark and undo within D1's 100-parameter limit; `prune` at now+61 days deletes an unread unsaved item and keeps a saved one and a read one younger than 60 days; `listItems({state:'saved'})` returns saved items whose feed was removed.
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement** with `INSERT ... ON CONFLICT(canon_url) DO NOTHING` (as built: the first stored copy wins, so `read_at`, `saved_at` and `note` are never touched). Removing a feed deletes its unread unsaved items and sets `feed_id` NULL on read and saved ones.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 3: API router, auth and CORS

**Files:**
- Create: `src/index.js` (exports `{ fetch, scheduled }`), `src/http.js`, `wrangler.toml` (D1 binding `DB`, cron `0 * * * *`)
- Test: `tests/http.test.js`

**Interfaces:**
- Consumes: store (Task 2).
- Produces: routes from the spec API section. JSON bodies; errors as `{"error": string}`.

- [ ] **Step 1: Write failing tests** calling `worker.fetch(new Request(...), env)` with the shim DB: no or wrong `Authorization: Bearer` gives 401 on every route; `OPTIONS` from an allowed origin gives 204 with `Access-Control-Allow-Origin` echoed; a disallowed origin gets no CORS header; `POST /items/read {ids}` then `GET /items?state=unread` excludes them; `POST /items/read {undo: <batch>}` restores them.
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement** a table-driven router; constant-time passphrase compare.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 4: Scheduled fetch, 80 Level media, feeds and OPML

**Files:**
- Create: `src/fetcher.js`, `src/eightylevel.js`, `src/opml.js`, `src/seed.js`
- Test: `tests/fetcher.test.js`, `tests/eightylevel.test.js` (fixture: saved 80 Level article HTML), `tests/opml.test.js` (fixture: the user's Feeder OPML)

**Interfaces:**
- Produces: `refreshAll(env, fetchFn = fetch) -> {feeds: number, inserted: number, errors: string[]}`, `extractMedia(html) -> {images: string[], videos: string[], youtube: string[]}`, `parseOpml(xml) -> Array<{title, url, siteUrl}>` (skips entries with empty `xmlUrl`). `/refresh` and `scheduled` both call `refreshAll`; the default feeds from `seed.js` are added only to a brand-new database (no feeds, items, or digests).

- [ ] **Step 1: Write failing tests**: with a stub `fetchFn` where one feed throws and one returns 403, `refreshAll` still inserts the others and records `last_error` on both; `extractMedia` on the fixture returns the `cdn.80.lv/api/upload/content/` full-size images (not the `contain_620x348` variants), any `.gif/.mp4/.webm`, and YouTube ID `-qJq9C5V9iM`; `parseOpml` on the Feeder file returns 10 entries (the empty Game Dev entry skipped); fetch requests send a browser-like `User-Agent`.
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** `extractMedia` parses `__NEXT_DATA__` JSON and walks it for URLs; `refreshAll` fetches feeds in parallel with a 10 s timeout each, then scrapes up to 20 `itemsNeedingMedia` for `80.lv` items.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 5: Digest

**Files:**
- Create: `src/digest.js`
- Test: `tests/digest.test.js`

**Interfaces:**
- Produces: `POST /digest -> {id, created, itemIds, markdown}`; `buildDigestPrompt(items) -> string`; `createDigest(env, fetchFn) -> Digest`.

- [ ] **Step 1: Write failing tests**: zero unread returns 400 `{"error":"nothing unread"}` and `fetchFn` is never called; 250 unread sends 200 (newest); the request body has the model and headers from Global Constraints; a Claude error response surfaces as 502 with its message; the stored digest's `itemIds` match the items sent. Prompt asks for Markdown grouped by theme (industry news, Unity and tech, art and demos, releases, other), each bullet ending with `[source](url)`.
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Item text sent: title, source, first 300 chars of summary with tags stripped, url.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 6: Deploy the Worker and probe Reddit

Needs the user: a Cloudflare account and `npx wrangler login` run by them.

- [ ] **Step 1:** User runs `npx wrangler login` in `apps/feed-reader/tools/worker`.
- [ ] **Step 2:** `npx wrangler d1 create feed-reader`, put the id in `wrangler.toml`, `npx wrangler d1 execute feed-reader --remote --file schema.sql`.
- [ ] **Step 3:** User runs `npx wrangler secret put PASSPHRASE` and `npx wrangler secret put ANTHROPIC_API_KEY` (values typed by them, never in chat).
- [ ] **Step 4:** `npx wrangler deploy`, then `POST /refresh` with the passphrase. Expected: 9 feeds, items inserted, `errors` lists any blocked feed.
- [ ] **Step 5:** If Reddit errors, switch those two feeds to `https://www.reddit.com/r/<sub>/top.json?t=week` with JSON parsing in `fetcher.js` (add a test), redeploy, re-probe. If still blocked, leave them erroring and report to the user.
- [ ] **Step 6: Commit** `wrangler.toml` (D1 id is not secret).
- Outcome (2026-12-18): Reddit answered 403, 429 or 404 from Cloudflare, the JSON endpoint and FetchRSS also failed, and no Reddit app could be created, so both Reddit feeds were dropped. VGC's own feed also refused Cloudflare and now comes through Google News. Seed count is 7.

### Task 7: Visual direction, then the page

**Files:**
- Create: `apps/feed-reader/index.html`, `style.css`, `app.json` (as built: `{"name":"Feed Reader","description":"Catch up on game-dev news in one place, with AI digests and nothing shown twice.","icon":"book","color":"blue"}`), and as built `js/api.js`, `js/app.js`, `js/cache.js`, `js/theme.js`, `js/sanitize.js`, `js/markdown.js` (list, reader, digest and settings code live in `app.js`)
- Test: `apps/feed-reader/tests/sanitize.test.js`, `tests/api.test.js`

**Interfaces:**
- Consumes: Worker API (Tasks 3 to 5).
- Produces: `api.get/post/del(path, body?)` that throws `AuthError` on 401; `sanitizeHtml(html) -> string` allowing only `p, a[href http(s)], img[src https], ul, ol, li, em, strong, blockquote, br, h2-h4`.

- [ ] **Step 1: Palette gate.** Show at least 3 palettes with hex swatches and roles; wait for the pick.
- [ ] **Step 2: Layout gate.** Show at least 3 layouts in the chosen palette, logo bottom-right; wait for the pick. Record both in the spec's Design direction section.
- [ ] **Step 3: Write failing tests**: `sanitizeHtml` removes `<script>`, `onerror`, `javascript:` hrefs and keeps a plain `<img src="https://...">`; `api` throws `AuthError` on 401.
- [ ] **Step 4: Run `node --test apps/feed-reader/tests/`.** Expected: FAIL.
- [ ] **Step 5: Implement** the page in the chosen layout: tabs Unread / Saved / Read / Digests; source filter; IntersectionObserver marks an item read when it has been fully visible then scrolled above the viewport, batched to one `POST /items/read` per 2 s; Undo toast; Save with note and Markdown export of saved items; 80 Level items render images/GIFs, `<video>` for mp4/webm, and click-to-load YouTube embeds; Summarize button opens the digest and marks its `itemIds` read; Settings for Worker URL, passphrase, feeds, OPML import, Refresh now; 401 reopens the passphrase prompt; the last fetched list is cached in IndexedDB (`feedReader` database) and shown first on start-up, then replaced by the API response.
- [ ] **Step 6: Run tests and `node scripts/sync-logo.mjs`.** Expected: PASS, logo copied.
- [ ] **Step 7: Commit.**

### Task 8: End-to-end check

- [ ] **Step 1:** `node --test scripts/*.test.mjs`, `node scripts/build-directory.mjs`, `node scripts/sync-logo.mjs --check`, and worker `npm test`. Expected: all pass.
- [ ] **Step 2:** Serve `_site` on port 8080, open the page in the browser pane against the deployed Worker: items load, an 80 Level item shows its media, scrolling past marks read, reload keeps them hidden, save and export work, Summarize returns a grouped digest.
- [ ] **Step 3:** Open a PR via the `pr-content` skill.
