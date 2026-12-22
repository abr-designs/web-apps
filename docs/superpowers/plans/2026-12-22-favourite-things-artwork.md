---
created_by: Claude (claude-opus-5-6)
date: 2026-12-22
---

# Favourite Things Artwork Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every category one image shape, fill missing images automatically, and let people pick or paste a different image.

**Architecture:** An item's `img` key still names its image. Two new key prefixes cover TVmaze and pasted links. `imagesFor()` returns every URL to try in order, and `renderArt()` walks that list, ending at a title cover. Lookups live in a new `js/artwork.mjs`.

**Tech Stack:** Vanilla JavaScript ES modules, CSS, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-favourite-things-design.md` ("Artwork" and "Missing artwork")

## Global Constraints

- No API key, server or dependency.
- Link format stays at version 1. `VALID_IMG` only gets looser, so every existing link and draft keeps its images. An out-of-date cached page shows its letter tile for the new keys.
- Image URLs reach the page only as `img.src`. Item links are still rebuilt from kind and ID.
- Lookups take `fetchImpl` and use the existing 10 second timeout. A failed image lookup is silent.
- Paths below are relative to `apps/favourite-things/`. Commit through the `commit` skill.

## Review Focus

1. A background lookup finishes while the person is typing a note: the field keeps its focus and text.
2. An item is removed, or its image changed by hand, before its lookup finishes: the late result is ignored.
3. Two shows share a title (Bluey 1976 and 2018): the wrong year's poster is not used.
4. A hostile image key in a share link (`javascript:`, `data:`, `http:`, an IP address, `localhost`, a user name in the URL, quotes): dropped.
5. A pasted link to a web page rather than an image: a clear message, and nothing is saved.

### Task 1: Image keys and sources

**Files:** `js/items.mjs`, `tests/items.test.mjs`, `tests/codec.test.mjs`, `docs/share-links.md`, `docs/items-and-providers.md`

**Produces:**
- `customImageKey(text): string`, giving `h:` plus the URL without `https://`, or `""` when it is not allowed.
- `imagesFor(item, { large = false } = {}): string[]`, replacing `imageFor()`.

| Key | URL |
|---|---|
| `z:<n>/<n>` (shows) | `https://static.tvmaze.com/uploads/images/medium_portrait/<n>/<n>.jpg`; `original_untouched` when large |
| `h:<rest>` (any kind) | `https://<rest>` |
| Empty, Steam game | `library_600x900.jpg` (`library_600x900_2x.jpg` when large), then `header.jpg` |

- [ ] Tests: each row above; a Steam game with a Wikimedia key uses that key first; every hostile value in Review Focus 4 is dropped by both `customImageKey()` and `sanitizeList()`; 301 characters is refused; `z:` and `h:` keys survive a share link round trip; the frozen links still decode. See them fail.
- [ ] Implement, including the `z:` case in `compactImage()`. Move callers of `imageFor()` to `imagesFor()`. See the tests pass.
- [ ] In `docs/share-links.md`, add "Add an image key prefix" to the version table: no new version, and an out-of-date page shows the title tile. Update the key table in `docs/items-and-providers.md`. Commit.

### Task 2: One shape per category

**Files:** `js/cards.mjs`, `js/backdrop.mjs`, `js/viewer.mjs`, `css/style.css`, `css/viewer.css`, `tests/cards.test.mjs` (new)

**Consumes:** `imagesFor()`

**Produces:** `needsFit(width, height, boxRatio): boolean`, true when filling the box would crop away more than 20% of the image; `renderArt(item, { large } = {})`. `styleKind()` is removed.

- [ ] Tests for `needsFit` against a 2:3 box: 353x500 and 210x295 are false; 316x316, 500x281 and 460x215 are true. See them fail, then implement.
- [ ] `renderArt()` tries each URL in turn. On load it adds `is-fitted` and a blurred copy behind the image when `needsFit()` says so. When every URL fails it shows the title cover: the full title over an accent-tinted background, shrinking for long titles and clipped at the box.
- [ ] `createBackdrop().show()` takes the URL list and moves to the next one on error, so a Steam game without tall art still gets a banner. The latest call still wins.
- [ ] Remove the wide game card and the `boxart` styles. Align `.chapter-row` and `.shelf-row` cards along the top. The opening section's cover uses `large`. Commit.

### Task 3: Automatic lookups

**Files:** `js/artwork.mjs` (new), `js/providers.mjs` (export its JSON helper), `js/editor.mjs`, `tests/artwork.test.mjs` (new)

**Produces:**
- `sameTitle(a, b): boolean`, ignoring case, accents and punctuation.
- `findImages(item, fetchImpl = fetch): Promise<string[]>`, up to 8 matching keys in the spec's order with no duplicates. One failing source never hides the others.
- `fillImage(item, { fetchImpl, loads }): Promise<string>`, the key to use, or `""` to keep the current one. `loads(url): Promise<boolean>` tests an image in the browser.

- [ ] Tests with fake responses: a TVmaze poster beats the Wikipedia image; a different title or a year two apart is refused; a show with no year takes the first title match; a book without a cover takes another edition's; a Steam game asks Wikipedia only when both Steam images fail; a 429 or timeout gives `""`. See them fail, then implement.
- [ ] After an item is added, the editor calls `fillImage()` without waiting. If the item is still listed and its `img` is unchanged, it saves the key and replaces only that card's artwork. Commit.

### Task 4: Change image and credit

**Files:** `js/imageDialog.mjs` (new), `js/editor.mjs`, `js/viewer.mjs`, `css/style.css`, `docs/architecture.md`, `docs/items-and-providers.md`

**Consumes:** `findImages()`, `customImageKey()`

**Produces:** `openImageDialog(item): Promise<string | null>`, the chosen key, or `null` when cancelled.

- [ ] Add a "Change image" button to each editable card. The dialog shows the found images as pickable thumbnails and an "Image link" field with a "Use link" button.
- [ ] Messages: "Paste a link that starts with https://" for a refused link; "That link didn't open as an image. Try right-clicking the picture and copying its image address." when it doesn't load; "No other images found. You can paste a link instead." when there are none. Under the field: "The image stays on that site, so it can disappear if they remove it."
- [ ] Show the TVmaze credit at the bottom of the editor, and at the bottom of a shared page when a listed show has a `z:` key. Update both docs.
- [ ] Browser check at 1440x900 and 375x812 in both themes: a mixed game row (Steam, searched, square art, no art), a show with no Wikipedia image, a pasted link, a web page link, every Review Focus line, reload, and the shared page made from that draft.
- [ ] Run the app tests, `node --test scripts/*.test.mjs`, `node scripts/build-directory.mjs` and `node scripts/sync-logo.mjs --check` in parallel. Commit, then have one fresh reviewer check the change.
