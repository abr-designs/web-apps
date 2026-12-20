---
created_by: Claude (claude-opus-5-5)
date: 2026-12-20
---

# Feed Reader Scripted Digest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One button turns every unread item into a front page with no AI involved.

**Architecture:** `buildAutoDigest(items)` in `tools/worker/src/digest-auto.js` is a pure function from stored items to digest Markdown. `POST /digest/auto` runs it, adds pictures with the existing `addImages`, and saves the digest. The page calls that route from a new main button.

**Tech Stack:** Cloudflare Worker and D1, plain JS modules, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-17-feed-reader-design.md`, "Scripted digests (amendment, 2026-12-20)"

## Global Constraints

- No schema change and no new dependency. Attribution on new files and functions.
- The Workers free plan allows 10 ms of CPU per request, so 200 items must build in a few milliseconds.
- Feed text is untrusted: it must not be able to add links, images or headings to the digest.

## Review Focus

- Two unread items about the same story still merge, even when the whole batch is tiny (Task 1).
- Feed text holding Markdown stays plain text (Task 1).
- An item with no web link is named by its source with no broken link (Task 1).
- A tutorial called a guide from 80 Level or Catlike Coding stays a story (Task 1).
- Items left out of the text still count as covered, so they leave Unread (Task 2).

### Task 1: `buildAutoDigest(items) -> string`

- [x] Tests in `tools/worker/tests/digest-auto.test.js` for each spec rule and the review focus lines; run them and see them fail.
- [x] Implement `tools/worker/src/digest-auto.js`; run the tests and see them pass.

### Task 2: `POST /digest/auto`

- [x] Route tests: 201 with the stored digest and every item id, pictures included, Claude never called, 400 `nothing unread` when empty.
- [x] `createAutoDigest(env, now)` in `digest.js` and the route in `index.js`.

### Task 3: Make digest button

- [x] `#btn-make-digest` as the accent button labelled `Make digest (N)`; Copy for Claude becomes a plain button.
- [x] Browser check with the real items on a local Worker: light and dark, PC and phone width.
