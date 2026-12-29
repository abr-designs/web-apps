---
created_by: Claude (claude-opus-5-6)
date: 2026-12-29
---

# Jam Roulette Embed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a spinner-only `?embed` mode to Jam Roulette with read-only locked reels, plus a button in the full app that copies the embed link.

**Architecture:** A new DOM-free module, `js/embed.js`, builds and parses the embed hash. `main.js` uses it to load state, skips storage and URL writes in embed mode, and renders static locks. A class set on `<html>` in `<head>` drives the CSS that hides everything else.

**Tech Stack:** Plain HTML, CSS and ES modules. Tests use `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-29-jam-roulette-embed-design.md`

## Global Constraints

- Work in `D:/Repos/weba-wt/jam-roulette-embed` on branch `apps/jam-roulette-embed`. No new dependencies.
- The widget neither reads nor writes `localStorage` and never changes its own URL.
- `max` is 2 to 64, default 16. Existing share links keep working.
- No em dashes, no hard-wrapped prose. Commits go through the `commit` skill.

## Review Focus

- A lock on a reel whose key is missing or was renamed: the reel spins normally and shows no lock.
- `max` that is missing, non-numeric or out of range: 16 is used.
- Every visible reel locked: no Spin button, and Space does nothing.
- Storage blocked inside a third-party iframe: the widget loads and spins.
- A widget 320px wide: no horizontal scrolling, and Spin stays reachable.

---

### Task 1: Embed link module

**Files:** Create `apps/jam-roulette/js/embed.js`. Test `apps/jam-roulette/tests/embed.test.mjs`.

**Interfaces (produces):**
- `buildEmbedHash(reelIds: string[], state: {active, locked, result, maxColors}): string`, with no leading `#`
- `parseEmbedHash(hash: string, reelIds: string[], isValid: (id, key) => boolean): {active, locked, result, maxColors}`

- [ ] **Step 1: Write the failing tests** with ids `["mechanic", "input", "palette"]`:
  - Round trip: mechanic `dash`, input `one-button` locked, palette active without a result, max 8. Building gives `mechanic=dash&input=one-button&palette=&lock=input&max=8`, and parsing returns the same active, locked and result values.
  - Building leaves out inactive reels, and omits `lock` when no active reel with a result is locked.
  - Parsing `input=gone&lock=input` with `isValid` false gives input active, unlocked and without a result.
  - Parsing max values `""`, `abc`, `1`, `65` and `8.5` gives 16. `2` and `64` are kept.
  - Parsing an empty hash or `foo=bar` gives all reels active and none locked.
- [ ] **Step 2:** Run `node --test apps/jam-roulette/tests/*.test.mjs`. Expect failure: module not found.
- [ ] **Step 3:** Implement both functions with `URLSearchParams`. A leading `#` is accepted when parsing.
- [ ] **Step 4:** Run the tests again. Expect all to pass.

### Task 2: Widget mode, embed button and docs

**Files:** Modify `apps/jam-roulette/index.html`, `js/main.js` (`save`, `load`, `syncReel`, `build`, `spin`), `css/style.css`, `README.md`, and the Logo section of the root `CLAUDE.md`.

**Interfaces (consumes):** both functions from Task 1.

- [ ] **Step 1:** In `index.html`, add an inline `<head>` script that adds class `embed` to `<html>` when the query has `embed`. Add button `#copy-embed` ("Copy embed link") after `#copy`, and link `#spin-yourself` ("Spin yourself ↗", `target="_blank"`, `rel="noopener"`) in `.controls`, visible only in embed mode.
- [ ] **Step 2:** In `main.js`, `load()` takes its state only from `parseEmbedHash` in embed mode. `save()` skips `history` and `localStorage` there, and sets the `#spin-yourself` href to the app URL without a query plus the normal share hash.
- [ ] **Step 3:** In embed mode, a locked reel renders its lock as a `<span role="img" aria-label="Locked">` and other reels render none. Hide `#spin` when every active reel is locked.
- [ ] **Step 4:** `#copy-embed` copies the app URL with `?embed#` plus `buildEmbedHash(...)`. Disable it during a spin and when no reel is active.
- [ ] **Step 5:** Under `.embed` in the CSS, hide `.top`, `.toggles`, `.prompt`, `#copy`, `#copy-embed`, `.slider`, `.foot` and `.app-logo`. Tighten the body padding, reel height and grid minimum width.
- [ ] **Step 6:** Document the link format, Notion steps, an iframe snippet and `js/embed.js` in the README. Add one line to `CLAUDE.md`: views meant to be embedded in other sites hide the logo.
- [ ] **Step 7: Verify in a browser** using a scratch page with two widgets in iframes, at 320px and 900px wide. Check every Review Focus line, plus: locks hold through five spins, `jam-roulette:v1` is unchanged, a reload restores the link's state, "Spin yourself" carries the result over, an old share link opens, and the full app has no console errors.
- [ ] **Step 8:** Run `node --test scripts/*.test.mjs apps/jam-roulette/tests/*.test.mjs`, `node scripts/build-directory.mjs` and `node scripts/sync-logo.mjs --check`. Expect all to pass.
- [ ] **Step 9:** Commit both tasks, the spec and this plan through the `commit` skill.
