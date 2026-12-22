---
created_by: Claude (claude-opus-5-6)
date: 2026-12-22
---

# Favourite Things Game Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add games by title search, with the Steam link paste kept in the same box.

**Architecture:** Games join the existing Wikipedia search. Searched games carry a `w:` ID prefix, which decides their link, image and card shape. Pasted Steam games keep their plain numeric ID and current behaviour.

**Tech Stack:** Vanilla JavaScript ES modules, CSS, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-favourite-things-design.md` ("Game search" and "Searched games")

## Global Constraints

- No API key, server or dependency.
- Link format stays at version 1. Every existing share link and draft keeps its Steam games.
- Paths below are relative to `apps/favourite-things/`.

## Review Focus

1. A Steam link pasted into the search box gives that game with no network call.
2. A link from any other site shows a clear message and is never sent as a search.
3. Characters, series, soundtracks, awards and studios stay out of the results.
4. A hostile `w:` ID or image key in a share link is dropped.
5. A game with no Wikipedia image shows the first-letter tile.

### Task 1: Item rules

**Files:** `js/items.mjs`, `tests/items.test.mjs`, `tests/codec.test.mjs`

**Produces:** `isSearchedGame(item): boolean`; game IDs `w:<digits>`; Wikimedia image keys on games.

- [ ] Tests: ID and image rules, Backloggd link, image round trip, share link round trip. Run them and see them fail.
- [ ] Implement in `VALID_ID`, `VALID_IMG`, `linkFor()`, `imageFor()` and `compactImage()`. Run them and see them pass.

### Task 2: Search

**Files:** `js/providers.mjs`, `tests/providers.test.mjs`

**Produces:** `searchGames(term, fetchImpl = fetch, options): Promise<Item[]>`, which throws `LookupError('unsupported-link')` for a link that isn't a Steam game.

- [ ] Tests: result filter, title and year cleanup, `w:` prefix, Steam link without a fetch, other links refused. Run them and see them fail.
- [ ] Implement by adding `game` to the Wikipedia filter and search hint. Run them and see them pass.

### Task 3: Dialog, cards and docs

**Files:** `js/addDialog.mjs`, `js/cards.mjs`, `js/editor.mjs`, `css/style.css`, `docs/items-and-providers.md`

- [ ] Move `game` from `PASTE` to `SEARCH`, and point the no-results message at the Steam link.
- [ ] Give searched games the tall card, with `object-fit: contain`.
- [ ] Update the docs, then check search, Steam paste, both card shapes, reload and the shared page in a browser.
