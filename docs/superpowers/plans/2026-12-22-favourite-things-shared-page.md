---
created_by: Claude (claude-opus-5-6)
date: 2026-12-22
---

# Favourite Things Shared Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the shared page's plain shelves with a cross-fading Spotlight opening and one full-screen chapter per category.

**Architecture:** `renderViewer()` keeps its signature and builds the new sections. Rotation timing lives in `js/rotator.mjs`, which has no DOM code so it can be tested. The fading banner lives in `js/backdrop.mjs`. All new styles go in `css/viewer.css`, so the editor's styles are untouched.

**Tech Stack:** Vanilla JavaScript ES modules, CSS, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-favourite-things-design.md` ("Shared page" and "Shared page look")

## Global Constraints

- No dependency, server, build step or new font. Outfit weights stay 400, 600 and 700.
- Colours come from the existing tokens in `css/style.css`. Both themes must work.
- The editor, drafts, share link format and message pages stay as they are.
- Item text goes in through `el()` / `textContent`. Image URLs come only from `imageFor()` and are set as `img.src`, never written into CSS.
- New files and functions carry the attribution in `~/.claude/templates/code-attribution.md`.
- Paths below are relative to `apps/favourite-things/`. Run commands from the repo root. Commit through the `commit` skill.
- Other sessions share this worktree: check `git status` before each task and stage only the task's files.

## Review Focus

1. A list with one item: nothing rotates, no pause button shows, and the page still looks complete.
2. A missing or failing image: the banner fades to the plain background, and the previous item's artwork never stays up under the wrong name.
3. A 120-character list title or a 500-character note on a 375px wide screen: all text is readable with no sideways page scroll.
4. Opening a second share link in the same tab: timers and observers from the first list stop.
5. A category with 40 items: the page stays smooth, because each banner only ever holds two images.

### Task 1: Rotation and list helpers

**Files:**
- Create: `js/rotator.mjs`, `tests/rotator.test.mjs`
- Modify: `js/items.mjs`, `tests/items.test.mjs`

**Interfaces:**
- Produces, in `js/items.mjs`: `spotlightItems(list): { label: string, item: Item }[]`, the first item of each `shelvesFor()` shelf; `titleSize(title): 'short' | 'medium' | 'long'`.
- Produces, in `js/rotator.mjs`: `createRotator(count, show, { intervalMs = 5000, setTimer, clearTimer } = {}): { goTo(index), start(), stop() }`. Timers default to `setInterval` and `clearInterval`. `show(index)` runs on every change.

- [ ] **Step 1: Write the failing tests**

```js
// items.test.mjs
test('spotlight takes the first item of each category in shelf order', () => {
  const items = [{ kind: 'game', id: '1' }, { kind: 'game', id: '2' }, { kind: 'song', id: 'track:a' }];
  assert.deepEqual(spotlightItems({ items }).map((s) => [s.label, s.item.id]), [['Songs', 'track:a'], ['Games', '1']]);
  assert.deepEqual(spotlightItems({ items: [] }), []);
});

test('title size follows length', () => {
  assert.equal(titleSize('x'.repeat(30)), 'short');
  assert.equal(titleSize('x'.repeat(31)), 'medium');
  assert.equal(titleSize('x'.repeat(60)), 'medium');
  assert.equal(titleSize('x'.repeat(61)), 'long');
});

// rotator.test.mjs
function setup(count) {
  const shown = [], timers = new Map();
  let id = 0;
  const rotator = createRotator(count, (i) => shown.push(i), {
    setTimer: (fn) => { timers.set(++id, fn); return id; },
    clearTimer: (key) => timers.delete(key),
  });
  return { rotator, shown, timers, tick: () => [...timers.values()].forEach((fn) => fn()) };
}

test('advances and wraps', () => {
  const { rotator, shown, tick } = setup(2);
  rotator.goTo(0); rotator.start(); tick(); tick();
  assert.deepEqual(shown, [0, 1, 0]);
});

test('starting twice keeps one timer and stopping clears it', () => {
  const { rotator, timers } = setup(3);
  rotator.start(); rotator.start();
  assert.equal(timers.size, 1);
  rotator.stop();
  assert.equal(timers.size, 0);
});

test('a single item never starts a timer', () => {
  const { rotator, timers } = setup(1);
  rotator.start();
  assert.equal(timers.size, 0);
});

test('rotation continues from the item picked with goTo', () => {
  const { rotator, shown, tick } = setup(4);
  rotator.goTo(2); rotator.start(); tick();
  assert.deepEqual(shown, [2, 3]);
});
```

- [ ] **Step 2:** Run `node --test apps/favourite-things/tests/*.test.mjs`. Expected: FAIL on the missing exports and module.
- [ ] **Step 3:** Implement the three functions.
- [ ] **Step 4:** Run the same command. Expected: PASS, including every existing test.
- [ ] **Step 5:** Commit.

### Task 2: Shared page structure and motion

**Files:**
- Create: `js/backdrop.mjs`, `css/viewer.css`
- Modify: `js/viewer.mjs`, `js/main.mjs`, `index.html` (link `css/viewer.css` after `css/style.css`), `docs/architecture.md`

**Interfaces:**
- Consumes: `spotlightItems()`, `titleSize()`, `createRotator()`, `shelvesFor()`, `headerTitle()`, `imageFor()`, `renderCard()`, `renderArt()`, `el()`.
- Produces: `createBackdrop(): { node: HTMLElement, show(url: string): void }` and `resetViewer(): void` in `js/viewer.mjs`, which stops every rotator and disconnects the observers. `renderViewer(root, actions, list)` is unchanged for callers.

- [ ] **Step 1: Build the banner.** `createBackdrop()` holds exactly two stacked `<img alt="">` layers inside an `aria-hidden` box. `show(url)` loads the hidden layer, then swaps which one has `is-on` once it has loaded. An empty URL or a load error fades both out. A newer `show()` call always wins over an older one that is still loading.
- [ ] **Step 2: Build the sections in `renderViewer()`.**

```text
section.spotlight.stage        backdrop, .stage-fade
  .spotlight-text              h1.spotlight-title[data-size=titleSize], p.spotlight-intro (if intro)
  .spotlight-pick              renderArt(item), .spotlight-kind (label), .spotlight-name (item title)
section.chapter.stage          one per shelf: backdrop, .stage-fade
  h2.chapter-title             shelf label
  .chapter-row                 renderCard(item, rank) for each item
```

`.spotlight-pick` holds one stacked entry per spotlight item, and only the current one has `is-on`; the others are `visibility: hidden` so screen readers skip them. The current card in a chapter has `is-active`.

- [ ] **Step 3: Wire the motion.** Each section has one rotator. It runs only while the section is on screen, the page isn't paused, the tab is visible, and no card in it is hovered or focused. One `IntersectionObserver` (`rootMargin: '0px 0px -20% 0px'`) tracks which sections are on screen; the first time a section appears, it gets `is-in` for good and calls `goTo(0)`, so banners further down don't load early. `pointerenter` and `focusin` on a card call `goTo()` for that card.
- [ ] **Step 4: Add the pause button.** It goes before "Create your own" in `actions`, as `button.button` reading "Pause motion" or "Play motion". It starts as "Play motion" when `prefers-reduced-motion: reduce` matches. Leave it out when no section has more than one item to rotate. The choice isn't saved.
- [ ] **Step 5: Clean up between lists.** `boot()` in `js/main.mjs` calls `resetViewer()` before anything else, and `renderViewer()` calls it before building.
- [ ] **Step 6: Style it in `css/viewer.css`.**

| Part | Values |
|---|---|
| `.stage` | `min-height: 100svh`, `position: relative`, `overflow: hidden`, `scroll-snap-align: start` |
| Page | `scroll-snap-type: y proximity` on `html:has(.spotlight)`; `main` bottom padding 0 |
| Top bar | On `body:has(.spotlight)`: fixed across the top, transparent, no blur |
| Backdrop image | `object-fit: cover`, `blur(14px)`, scaled so blurred edges stay outside the box, opacity 0.45 when on, 1.4s fade |
| `.stage-fade` | Spotlight fades from `--bg` at the left and bottom; chapters fade from `--bg` at the bottom |
| `.spotlight-title` | Weight 700, line height 0.95. Short `clamp(44px, 10vw, 150px)`, medium `clamp(36px, 7vw, 104px)`, long `clamp(30px, 5vw, 72px)`; `overflow-wrap: anywhere` |
| `.chapter-title` | Weight 700, `clamp(72px, 19vw, 280px)`, line height 0.95 |
| `.chapter-row` | Sideways scroll like `.shelf-row`, 128px bottom padding so cards clear the logo |
| Slide up | Title and row from `translateY(80px)` and opacity 0 to rest over 0.9s, row delayed 0.18s |
| `.card.is-active` | `--accent` border |
| Under 720px | Spotlight stacks in one column: cover (45vw wide), its caption, then the title |
| Reduced motion | No transitions or transforms, and content visible without `is-in` |

- [ ] **Step 7: Update `docs/architecture.md`.** Add the three new files to the file map, change the `css/style.css` row to say shared-page styles are in `css/viewer.css`, and describe `resetViewer()` under Modes.
- [ ] **Step 8:** Run the app's tests again. Expected: PASS.

### Task 3: Browser check and commit

- [ ] **Step 1:** Serve with `npx --yes http-server apps/favourite-things -p 8137 -c-1`. In the editor, build a list with an item in every category, including a Steam game, a searched game and an item with no image, then open Preview.
- [ ] **Step 2:** At 1440x900 and 375x812, in both themes, confirm the title and category names read clearly over bright and dark artwork. If they don't, lower the backdrop opacity. Confirm the page has no sideways scroll and the logo covers no card text.
- [ ] **Step 3:** Confirm the cross-fades, slide-ups, card hover and keyboard focus, pause button, card links and rank badges all work.
- [ ] **Step 4:** Check each Review Focus line in the browser. For line 2, block an image host in the browser's network tools. For line 4, change the URL fragment to a second list and confirm only the new list's sections change.
- [ ] **Step 5:** With reduced motion emulated, confirm all content shows, nothing moves and the button reads "Play motion".
- [ ] **Step 6:** Open the editor and a broken share link, and confirm both look as they did before.
- [ ] **Step 7:** Run `node --test scripts/*.test.mjs`, `node scripts/build-directory.mjs` and `node scripts/sync-logo.mjs --check`. Expected: all pass. Then commit.
