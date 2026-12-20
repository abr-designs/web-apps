---
created_by: Claude (claude-opus-5-5)
date: 2026-12-20
---

# Feed Reader Front Page Digests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A digest opens as a newspaper front page with a lead story, sections, inline images and an In brief strip.

**Architecture:** Claude writes headlines and paragraphs as Markdown. The Worker inserts an image line under each `###` headline when the digest is saved, matching the story's links to stored items. The page parses that Markdown into an edition and renders it in a reading view.

**Tech Stack:** Cloudflare Worker and D1, plain JS modules, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-17-feed-reader-design.md`, "Front page digests (amendment, 2026-12-20)"

## Global Constraints

- No em dashes and no hard-wrapped prose in any file. Attribution on new files and functions (`claude-opus-5-5`, 2026-12-20).
- No schema change, no new dependency, existing palettes kept, logo lines untouched.
- Image addresses are https only, and all digest text is escaped before it reaches the page.

## Review Focus

- A digest pasted from the Claude app wrapped in a code fence renders normally (Task 2).
- A story link with parentheses or tracking parameters still finds its image (Task 1).
- An image line written by Claude or planted in feed text is removed before saving (Task 1).
- Opening the reading view leaves list items alone; hiding the list must not count as scrolling past it (Task 3).
- Reopening an old edition says nothing about marking items read (Task 3).

### Task 1: Prompt and images on save

**Files:** Create `apps/feed-reader/tools/worker/src/digest-images.js`, `tools/worker/tests/digest-images.test.js`. Modify `tools/worker/src/digest.js`, `src/store.js`, `tests/digest.test.js`.

**Produces:** `itemImage(item) -> string|null`, `addImages(markdown, items) -> string`, `store.itemsByIds(db, ids) -> item[]`.

- [x] Tests: image choice (https image, YouTube thumbnail, image in the summary, none), insertion, stripping, tracking parameters, parentheses, a story without an image, both save routes, prompt wording and `Image: yes|no` per item.
- [x] Implement, then `npm test` in `tools/worker` passes.

### Task 2: Edition parsing and rendering

**Files:** Create `apps/feed-reader/js/edition.js`, `tests/edition.test.js`. Modify `js/markdown.js` (export `inline`).

**Produces:** `parseEdition(markdown) -> {intro: string, sections: [{title, stories: [{headline, image, body}], rest}]}`, `renderEdition(digest) -> html`, `editionSummary(markdown) -> {headline, image}`.

- [x] Tests: lead, sections, briefs, old bullet digests, code fences, escaping, https-only images.
- [x] Implement, then `node --test tests/*.test.js` passes.

### Task 3: Reading view and past editions

**Files:** Modify `apps/feed-reader/index.html`, `js/app.js`, `style.css`.

- [x] Read digest, a new digest and a Digests row all open the reading view. Back and the browser's back button close it and restore the scroll position.
- [x] Failed images remove their figure. No mark-read message when nothing changed.
- [x] Check in the browser on desktop and phone widths, dark and light, with real feed items.
- [x] Run `node --test scripts/*.test.mjs` and `node scripts/sync-logo.mjs --check`.
