---
created_by: Claude (claude-opus-5-6)
date: 2026-12-23
status: Not decided. Saved for later; do not start without the owner's go-ahead.
---

# Favourite Things Meals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Meals category where a meal is either a dish found by search or a recipe typed in by hand, with an optional recipe link.

**Architecture:** Meals join the existing Wikipedia search, with a second path in the add dialog for a meal of your own. Items gain one optional field, `link`, used only by meals. The share link format stays at version 1.

**Tech Stack:** Vanilla JavaScript ES modules, CSS, `node:test`.

**Spec:** The Design section below.

## Design

**Approaches considered**

| Approach | Trade-off |
|---|---|
| **Search plus your own (chosen)** | Covers known dishes and specific recipes. Most work. |
| Dish search only | Smallest change. Family recipes and specific online recipes can't be added. |
| Your own only | Holds any recipe. Every photo has to be found and pasted by hand. |
| User-named categories | Fits any subject, with no search or photos. Set aside once Meals turned out to be the need. |

**Behaviour**

- Meals is the last shelf, after Books. Ranking, notes, dragging, undo and "The best of the best" work as they do elsewhere.
- Search shows Wikipedia dishes with photos. Below the results, or in place of them when there are none or the search fails, is the button `+ Add "<term>" as your own`.
- Your own meal has a name, an optional recipe link and an optional photo link.
- The recipe link can be added, changed or cleared later on any meal, searched ones included.
- A card opens the recipe link, or the dish's Wikipedia page when there is none. A meal of your own with no link is a plain card.
- A card with a recipe link shows the site's name, so visitors see where it leads.
- Meal artwork is square.

**Out of scope:** reading details from recipe sites (they generally block browser requests), storing ingredients or steps, photo uploads, user-named categories.

**Sources tested on 2026-12-23:** Wikipedia found a fitting dish for most of about fifteen searches. It had nothing useful for "sheet pan gnocchi", which is what the by-hand path is for. TheMealDB allows browser requests but matched only two of six dishes, so it is left out.

## Global Constraints

- No API key, server or dependency.
- `LINK_VERSION` stays 1. Existing links and drafts decode to exactly the same content, and no existing entry in `tests/codec.test.mjs` is edited.
- A recipe link is `https`, on a named site, and at most 300 characters. This is the rule `customImageKey()` already applies.
- All item text reaches the page through `textContent`.
- Paths below are relative to `apps/favourite-things/`. Run tests from the repo root with `node --test apps/favourite-things/tests/*.test.mjs`.
- Functions carry the `@created` line used throughout the app.

## Before starting

On 2026-12-23 the worktree held uncommitted Share work from elsewhere: `docs/share-links.md`, `index.html`, `js/editor.mjs`, `tests/editor.test.mjs` and `preview-card.png`. Check that it has been committed first. Tasks 4 and 5 change some of the same files, and the Meals commits must not include it.

## Review Focus

1. A share link carrying `javascript:`, `http:`, an IP address or `localhost` as a recipe link shows the meal without that link. (Task 1)
2. A `link` on a movie or any other kind is dropped, so only meals can lead to an arbitrary site. (Task 1)
3. When the search fails or finds nothing, the meal can still be added by hand. (Task 3)
4. A half-typed or invalid recipe link in the editor never replaces the last valid one, and says what is wrong. (Task 4)
5. A meal of your own with no link gives a card that isn't a link, instead of one that reopens the page. (Task 4)

### Task 1: Item rules and share link

**Files:** `js/items.mjs`, `js/codec.mjs`, `tests/items.test.mjs`, `tests/codec.test.mjs`

**Produces**

- Kind `meal`: label `Meals`, singular `Meal`, last in `KINDS`, wire code `f`.
- Meal IDs: `w:<1 to 15 digits>` for a Wikipedia page, `o:<8 to 16 of a-z0-9>` for your own.
- `cleanLink(text: string): string`, the normalised `https://` address, or `""` when it isn't allowed.
- `item.link: string` on meals only, `""` when absent. Wire key `l`.
- `linkSite(item): string`, the host of `item.link` without a leading `www.`, or `""`.
- `isSquare(kind): boolean`, true for `song` and `meal`.

Steps

- [ ] Write the item tests:
  - `cleanLink('https://example.com/r?x=1#top')` is `https://example.com/r?x=1`.
  - `cleanLink()` gives `""` for `http://example.com/a`, `javascript:alert(1)`, `https://127.0.0.1/a`, `https://localhost/a`, `https://user:pw@example.com/a` and a 301-character address.
  - `sanitizeList()` keeps meals `w:77` and `o:k3j9x2ab`, and drops `77`, `o:` and `o:../x`.
  - It clears a bad `link` on a meal and keeps the meal. A movie with a `link` comes back with no `link` property.
  - `linkFor()` gives the recipe link when there is one, `https://en.wikipedia.org/?curid=77` for `w:77` without one, and `""` for an `o:` meal without one.
  - `linkSite()` gives `seriouseats.com` for `https://www.seriouseats.com/x`.
  - A meal accepts `u:`, `t:` and `h:` image keys, and `imagesFor()` expands each.
- [ ] Write the codec tests: a meal with a link and one without both survive `encodeList()`, `decodeList()` and `sanitizeList()`. The wire item of a meal without a link has no `l` key.
- [ ] Run the tests. The new ones fail.
- [ ] Implement in `js/items.mjs`. Move the checks in `customImageKey()` into `cleanLink()` and have `customImageKey()` build its key from the result, so there is one rule. `needsStill()` stays false for meals.
- [ ] Implement in `js/codec.mjs`. Handle `l` separately from `ITEM_KEYS`, as `r` is handled for the list: write it only when set, and add `link` to the decoded item only when `l` is present. Putting it in `ITEM_KEYS` would add an empty `link` to every item and break the frozen link tests.
- [ ] Run all tests. Everything passes with the frozen entries untouched.
- [ ] Commit.

### Task 2: Dish search and images

**Files:** `js/providers.mjs`, `js/artwork.mjs`, `tests/providers.test.mjs`, `tests/artwork.test.mjs`

**Consumes:** kind `meal` and `w:` meal IDs from Task 1.

**Produces**

- `searchScreen(term, 'meal')`, returning meals with `sub` set to the Wikipedia description and `link: ''`.
- `makeOwnMeal({ title, link = '', img = '' }): item`, with a random `o:` ID of 12 characters.

Steps

- [ ] Write the provider tests with these pages and descriptions:
  - Kept: Carbonara (`Italian pasta dish`), Banana bread (`Cake/Bread made from mashed bananas`), Irish stew (`Irish meat and vegetable stew`).
  - Dropped: List of pasta dishes (empty description), James Acaster (`English comedian (born 1985)`), Thai cuisine (`Culinary traditions of Thailand`), National dish (`Culinary dish strongly associated with a particular country`).
  - `Rasam (dish)` gets the title `Rasam`. The ID is `w:` plus the page ID.
  - The request URL carries the hint `dish`.
  - Two `makeOwnMeal()` calls give different IDs, and both items pass `sanitizeList()`.
- [ ] Write the artwork test: `findImages()` for a meal returns images from pages with the same title, whatever the subtitle says.
- [ ] Run the tests. The new ones fail.
- [ ] Implement. This pattern for `KEEP.meal` was tried against live results: `/\b(dish|dishes|food|stew|soup|salad|bread|cake|pie|pastry|dessert|sandwich|curry|sauce|noodles?|pasta|dumplings?|pancakes?|cookies?|biscuits?|snack|casserole|confection|sweet|breakfast|meal)\b/i`. It needs an extra exclusion for `strongly associated with`. In `js/artwork.mjs`, give meals their own source that matches on title alone, because `wikipediaImages()` compares subtitles as years.
- [ ] Run all tests. They pass.
- [ ] Commit.

### Task 3: Add dialog

**Files:** `js/addDialog.mjs`, `css/style.css`; create `tests/addDialog.test.mjs`

**Consumes:** `makeOwnMeal()`, `searchScreen()`, `cleanLink()`, `customImageKey()`, and `hasWorkingImage()` from `js/artwork.mjs`.

**Produces:** `openAddDialog('meal')`, resolving a searched dish, a meal of your own, or null.

Copy

| Place | Text |
|---|---|
| Search label and placeholder | `Search for a dish`, `Carbonara` |
| By-hand button | `+ Add "<term>" as your own` |
| Fields | `Name`, `Recipe link (optional)`, `Photo link (optional)` |
| Bad recipe link | `Paste a link that starts with https://` |
| Bad photo link | `That link didn't open as an image. Try right-clicking the picture and copying its image address.` |

Steps

- [ ] Write the tests, using `tests/fakeDom.mjs`:
  - Choosing a search result resolves that dish.
  - The by-hand button appears after results, after an empty search and after a failed search. Other kinds never show it.
  - Pressing it swaps the search for the three fields, with Name filled from the term.
  - A name alone resolves a meal with an `o:` ID. An empty name doesn't submit.
  - A bad recipe link or a photo that doesn't load shows its message and keeps the dialog open.
  - Cancel resolves null from either view.
- [ ] Run the tests. They fail.
- [ ] Implement. Put the by-hand form in its own function in the same file, so `openAddDialog()` only decides which view to show.
- [ ] Run all tests. They pass.
- [ ] Commit.

### Task 4: Cards, editor and shared page

**Files:** `js/cards.mjs`, `js/editor.mjs`, `js/viewer.mjs`, `css/style.css`, `css/viewer.css`, `tests/viewer.test.mjs`, `tests/editor.test.mjs`

**Consumes:** `linkFor()`, `linkSite()`, `isSquare()`, `cleanLink()`.

Steps

- [ ] Write the viewer tests: a meal with a recipe link is an `a` with that address and a `.card-site` reading the host; a searched dish without one opens Wikipedia and has no `.card-site`; a meal of your own without one is a `div`.
- [ ] Write the editor tests: only meal cards have a `Recipe link (optional)` field; a valid link is saved; `http://example.com` leaves the saved link as it was and shows `Paste a link that starts with https://`; clearing the field clears the link.
- [ ] Run the tests. The new ones fail.
- [ ] Implement:
  - `renderCard()` creates an `a` only when `linkFor()` returns an address, and adds `.card-site` under the subtitle.
  - `js/editor.mjs`: `SINGULAR.meal` is `meal`, and `SUB_PLACEHOLDER.meal` is `Cuisine or source (optional)`.
  - Replace the `song` checks for artwork shape with `isSquare()`, in `renderArt()` and in the `--tallest` line of `buildHighlights()`. Leave the check in `buildChapter()`, which picks the Spotify player.
  - `.art-meal` takes the 1:1 ratio of `.art-song`. A card that isn't a link gets no pointer or hover effect.
- [ ] Run all tests. They pass.
- [ ] Commit.

### Task 5: Docs and browser check

**Files:** `docs/items-and-providers.md`, `docs/share-links.md`, `docs/architecture.md`, `CLAUDE.md`, `app.json`, `index.html`

Steps

- [ ] Update the docs: both kinds of meal in the category table; square artwork for songs and meals; wire code `f` and key `l`; the list shape with `link`. In `docs/architecture.md`, change the statement that a URL from the payload is never used directly: a recipe link is, after `cleanLink()`, with its site shown on the card.
- [ ] Add meals to the description in `app.json`, the first line of `CLAUDE.md`, and the `description` and `og:description` tags in `index.html` if those have landed. If `preview-card.png` names the categories, tell the owner it needs redoing.
- [ ] In the browser, at desktop width and at 375px: add a searched dish, a meal with a recipe link and photo, and one with a name only. Share the list, open the link, and check the cards, the ranked opening and light and dark themes. The console shows no errors.
- [ ] Open a share link made before this change. Its content is the same.
- [ ] Run `node --test scripts/*.test.mjs`, `node scripts/build-directory.mjs` and `node scripts/sync-logo.mjs --check` from the repo root. All pass.
- [ ] Commit.
