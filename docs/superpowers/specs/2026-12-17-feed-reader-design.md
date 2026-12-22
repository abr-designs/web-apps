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
- An item is read once it is opened, or once a digest covering it is opened. Scrolling past an item leaves it unread (changed 2026-12-20). Read items never reappear on any device, even if a feed re-publishes them with a new date.
- Undo for a mark-read, from the toast that reports it, and a Read tab to find read items again.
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
- **Claude:** the API key is a Worker secret. `POST /digest` sends the unread items (title, source, summary text, link) to Claude and stores the result. Model: `claude-opus-5-5` through the Anthropic SDK, `max_tokens` 16000, with server-side refusal fallback (`fallbacks: 'default'`). This path stays for later use; on the Claude Pro plan the digest is written through Copy for Claude or the `/feed-digest` skill.

## Digests without API credits (amendment, 2026-12-17)

The user is on a Claude Pro plan, which includes no API credits, so digests can be written by Claude through the plan while the API path stays for later.

- `GET /config` reports `{claudeApi: boolean}`; the page shows the API Summarize button only when the Worker has `ANTHROPIC_API_KEY`. `POST /digest` without a key returns 503 with a clear message.
- `GET /digest/prompt` returns `{prompt, itemIds}` for the newest 200 unread items, the same prompt the API path sends.
- `POST /digests` with `{markdown, itemIds}` stores a digest written elsewhere.
- Page: Copy for Claude copies the prompt; a paste box saves Claude's answer as a digest and marks its items read. The pending item ids survive a reload, so the user can switch to the Claude app on a phone.
- Claude Code: a `/feed-digest` project skill runs `apps/feed-reader/tools/digest/feed-digest.mjs` to fetch the prompt, has the session write the digest, and saves it back. Worker URL and passphrase come from a git-ignored `.env` beside the script.

## Front page digests (amendment, 2026-12-20)

Status: approved 2026-12-20.

**Why:** a digest of plain bullets reads as a wall of text. The user wants a newspaper or newsletter feel, with inline images and better sections.

**Goal:** a digest opens as a newspaper front page that is pleasant to read on PC and phone. **Anti-goals:** a wall of text, invented or mismatched pictures, empty image boxes. **Non-goals:** AI-generated images, email delivery, rewriting old digests, fetching pictures from article pages for feeds that carry none.

**Layout (picked: A, Front page):** masthead with title, date and story count; a short intro; one lead story with a large image; sections in two columns; an In brief strip. Columns collapse to one on a phone. Headlines and body use system serif fonts. The existing dark and light palettes stay.

**Where it opens:** Read digest on the Unread tab opens the front page in place of the item list, at a wider page width, with a Back button. The Digests tab becomes a list of past editions (date, lead headline, lead image) that each open the same view. Opening a new digest still marks its items read.

**Approaches considered:**

1. Markdown with images added on save (picked). Claude writes headlines and paragraphs, and the Worker inserts each story's image line by matching the story's links to the stored items. One text field holds the whole edition, it keeps working after items are deleted, and the database is unchanged.
2. Images looked up on each read. The stored text stays smaller, but every page load queries the items of up to 50 digests, and a deleted item loses its picture.
3. JSON from Claude. Precise fields, but a digest pasted from the Claude app breaks on one bad character, and old digests need a second format.

**Digest format:** an intro paragraph, then `## Lead story`, the existing five sections (Industry news, Unity and tech, Art and demos, Releases, Other), and `## In brief`. Each story is a `###` headline and one paragraph of two to four sentences ending in its source links. In brief holds one-line bullets for minor stories. Empty sections are left out. Each story appears once.

**Images:** the prompt tells Claude which items have an image, and Claude never writes image addresses. On save the Worker removes any image lines in the text, then adds the first https image (or YouTube thumbnail) among the items a story links to. All three routes (paste, Claude Code, API) share this step. A major story without an image stays in its section as text. An image that fails to load is removed from the page.

**Storage:** only image links are stored; browsers load the pictures from the publishers. On 2026-12-20 the database was 0.38 MB of the 500 MB free-plan limit, growing by an estimated 20 MB a year with a daily digest, so digests have no clean-up rule. If a publisher deletes a picture, that story shows as text.

**Old digests:** they open in the same view with the masthead, and their bullets render as they do today.

**Left to the builder:** type sizes, spacing, masthead title, and tests for the prompt, image matching, rendering and escaping.

**Release:** the Worker needs a redeploy for the new prompt and images; the page change reaches GitHub Pages after the merge.

## Scripted digests (amendment, 2026-12-20)

Status: approved 2026-12-20.

**Why:** writing a digest needs an agent or a copy and paste through Claude every time. The user wants a script to do it.

**Goal:** one button turns everything unread into a front page within seconds, with no AI, cost or pasting. **Anti-goals:** text the sources did not write, a page flooded by one game's guides. **Non-goals:** a written intro or analysis, daily automatic editions, changing the front page layout.

**Approaches considered:**

1. A script in the Worker (picked). Free, instant and works from the phone. It reuses the text each site sends, so there is no intro or "why it matters", and fixed rules sometimes merge or sort a story wrongly.
2. Claude Code run on a schedule on the PC. Keeps the written text, but still uses an agent and the Claude plan, and only runs while the PC is on.

**How it works:** `POST /digest/auto` takes the same unread items as the other routes (newest 200), builds the Markdown in the existing digest format, adds pictures and saves it. The front page and the Digests tab need no change.

**Rules:**

- **Merge:** items from different sources, published within three days of each other, become one story when they share enough uncommon words. The story uses the headline and summary of the item that has a summary, and links every source.
- **Story text:** the site's own summary as plain text, cut at a sentence end near 300 characters. Feed boilerplate such as "(Feed generated with FetchRSS)" is removed.
- **Lead story:** the story covered by the most sources that has a summary and a picture; the newest wins a tie.
- **Sections:** keywords in the headline first, then the source's usual section (80 Level to Art and demos, Catlike Coding and GDC to Unity and tech, itch.io to Releases, Game Developer to Industry news), then Other. Each section holds up to 8 stories, most-covered first, then newest.
- **In brief:** headline-only stories (all of VGC) and any beyond the 8 per section, one linked line each.
- **Guides:** walkthroughs, location guides and mission lists become one In brief line with a count, such as "43 guides and walkthroughs". They stay in the Read tab.
- **Broken titles:** a title that is only a web address (IGN) becomes a headline made from the words in the address. An item titled the same as its source is left out.

**Checked against the live database (2026-12-20, all 191 stored items):** 43 items were guides, all for GTA 6. A trial of the merge rule joined the matching stories about the 007 sequel, the Ubisoft layoffs, the Nintendo eShop rules and others, and wrongly joined one pair: two different protests at The Game Awards.

**Page:** the Unread tab's main button becomes **Make digest (N)**. Copy for Claude stays beside it as the plain secondary button, for when a written digest is wanted. `/feed-digest` and the API-key button are unchanged.

**Left to the builder:** the keyword lists, the merge threshold, and tests for each rule.

**Release:** the Worker needs a redeploy; the page change shows on the pull request preview after a push.

## Data (D1)

- `feeds`: id, title, url (unique), site_url, enabled (kept in the schema, unused: every feed is fetched), last_fetched, last_error.
- `items`: id, feed_id, guid, url, title, author, published, summary_html, media_json, read_at, saved_at, note. Dedup key: canonical URL (scheme, `www.`, trailing slash, and `utm_*` stripped), falling back to guid when an item has no http(s) link. A re-published item matches its existing row and keeps its `read_at`; the first stored copy wins (`ON CONFLICT DO NOTHING`).
- `digests`: id, created, item_ids, markdown.
- Unread, unsaved items older than 60 days are pruned, and feed items already older than 60 days are never stored. Saved items are never pruned.
- Removing a feed deletes its unread unsaved items. Read and saved items stay with no feed, so adding the feed back does not show them again.
- Item links are kept only when they are absolute http(s) URLs. Google News titles lose the trailing " - Source" it appends.
- The default feeds are added only to a brand-new database (no feeds, items, or digests).

## API

`GET /items?state=unread|read|saved&feed=`, `POST /items/read` (up to 1000 ids, returning a `batch` id; or `undo` with that batch id), `POST /items/:id/save` (with note), `DELETE /items/:id/save`, `GET|POST|DELETE /feeds`, `POST /feeds/import` (OPML), `POST /refresh` (manual fetch now), `GET /digests`, `POST /digests` (save one written elsewhere), `POST /digest/auto` (scripted), `POST /digest` (Claude API), `GET /digest/prompt`.

## Initial feeds

From the user's Feeder export: IGN PC (FetchRSS), Game Developer, VGC News (through a Google News `site:videogameschronicle.com` search feed), GDC YouTube, itch.io posts (FetchRSS), Catlike Coding, 80 Level `/feed`. Dropped: r/Unity3D and r/gamedev (Reddit refuses Cloudflare requests and no Reddit app could be created), the empty "Game Dev" folder entry, and `80.lv/articles/gamedev,tech` (a web page, covered by `/feed`).

## Risks

- Reddit and VGC refuse requests from Cloudflare IPs (confirmed with a probe Worker). Reddit was dropped and VGC moved to Google News.
- 80 Level page structure can change. Scraping failures fall back to the feed's cover thumbnail, are logged on the feed row, and are retried on the next two runs.
- Wrong passphrases are rate limited to about 10 a minute per address.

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

D1 schema details and indexes, the digest prompt wording and theme grouping, HTML sanitising of feed content, and Worker tests.
