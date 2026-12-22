// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// The read-only landing page a shared link opens.

import { shelvesFor, headerTitle, spotlightItems, titleSize, imagesFor } from './items.mjs';
import { el, renderArt, renderCard, renderCredit } from './cards.mjs';
import { createBackdrop } from './backdrop.mjs';
import { createRotator, STEP_MS } from './rotator.mjs';

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
function createOwnLink() {
  const link = el('a', 'button button-primary', 'Create your own');
  link.href = location.pathname;
  return link;
}

let teardown = null;

/** Stops the motion of the shared page being shown, if there is one. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function resetViewer() {
  teardown?.();
  teardown = null;
}

/**
 * Builds the opening section: the list title above a row with the first item of each category. Focus moves along
 * the row, enlarging one item at a time, and a bar below fills up until it moves on.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function buildSpotlight(list) {
  const node = el('section', 'stage spotlight');
  const backdrop = createBackdrop();
  const text = el('div', 'spotlight-text');
  const title = el('h1', 'spotlight-title', headerTitle(list));
  title.dataset.size = titleSize(headerTitle(list));
  text.append(title);
  if (list.intro) text.append(el('p', 'spotlight-intro', list.intro));
  const items = spotlightItems(list);
  const picks = items.map(({ label, item }) => {
    const pick = el('div', 'spotlight-pick');
    pick.append(renderArt(item, { large: true }), el('p', 'spotlight-kind', label), el('p', 'spotlight-name', item.title || 'Untitled'));
    return pick;
  });
  const pickBox = el('div', 'spotlight-picks');
  pickBox.style.setProperty('--count', items.length);
  // Keeps room for the tallest cover, so the page doesn't move when a square one has the focus.
  pickBox.style.setProperty('--tallest', items.some(({ item }) => item.kind !== 'song') ? 1.5 : 1);
  pickBox.append(...picks);
  node.append(backdrop.node, el('div', 'stage-fade'), text, pickBox);
  const progress = el('div', 'progress');
  progress.setAttribute('aria-hidden', 'true');
  progress.style.setProperty('--step', `${STEP_MS}ms`);
  if (items.length > 1) node.append(progress);
  const rotator = createRotator(items.length, (index) => {
    backdrop.show(imagesFor(items[index].item));
    picks.forEach((pick, i) => pick.classList.toggle('is-on', i === index));
    // A new element starts the fill animation again.
    progress.replaceChildren(el('div', 'progress-fill'));
  });
  return { node, rotator, cards: picks, count: items.length };
}

/**
 * Builds one category's section: its name over a banner that steps through its items, with the cards below.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function buildChapter(shelf, ranked) {
  const node = el('section', 'stage chapter');
  const backdrop = createBackdrop();
  const cards = shelf.items.map((item, i) => renderCard(item, ranked ? i + 1 : 0));
  const row = el('div', 'chapter-row');
  row.append(...cards);
  node.append(backdrop.node, el('div', 'stage-fade'), el('h2', 'chapter-title', shelf.label), row);
  const rotator = createRotator(cards.length, (index) => {
    backdrop.show(imagesFor(shelf.items[index]));
    cards.forEach((card, i) => card.classList.toggle('is-active', i === index));
  });
  return { node, rotator, cards, count: cards.length };
}

/**
 * Runs each section's rotation while it is on screen, the tab is visible, motion isn't paused and no card in it
 * is hovered or focused. Returns the pause button, or null when nothing rotates.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function startMotion(sections) {
  const states = sections.map((section) => ({ ...section, onScreen: false, hovered: false, focused: false }));
  const listeners = new AbortController();
  const { signal } = listeners;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sync = (state) => {
    const run = state.onScreen && !state.hovered && !state.focused && !paused && !document.hidden;
    if (run) state.rotator.start();
    else state.rotator.stop();
    state.node.classList.toggle('is-running', run);
  };
  const syncAll = () => states.forEach(sync);

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const state = states.find((s) => s.node === entry.target);
      state.onScreen = entry.isIntersecting;
      if (state.onScreen && !state.node.classList.contains('is-in')) {
        state.node.classList.add('is-in');
        // Tabbing backwards can focus a card before its section has appeared.
        if (!state.hovered && !state.focused) state.rotator.goTo(0);
      }
      sync(state);
    }
  }, { rootMargin: '-1px 0px -20% 0px' });

  for (const state of states) {
    observer.observe(state.node);
    state.cards.forEach((card, index) => {
      const hold = (key, on) => {
        state[key] = on;
        if (on) state.rotator.goTo(index);
        sync(state);
      };
      card.addEventListener('pointerenter', () => hold('hovered', true), { signal });
      card.addEventListener('pointerleave', () => hold('hovered', false), { signal });
      // A mouse click also focuses the card; only keyboard focus should keep holding it.
      card.addEventListener('focus', () => { if (card.matches(':focus-visible')) hold('focused', true); }, { signal });
      card.addEventListener('blur', () => hold('focused', false), { signal });
    });
  }
  document.addEventListener('visibilitychange', syncAll, { signal });

  teardown = () => {
    listeners.abort();
    observer.disconnect();
    states.forEach((state) => state.rotator.stop());
  };

  if (!states.some((state) => state.count > 1)) return null;
  const button = el('button', 'button');
  button.type = 'button';
  const label = () => { button.textContent = paused ? 'Play motion' : 'Pause motion'; };
  button.addEventListener('click', () => {
    paused = !paused;
    label();
    syncAll();
  }, { signal });
  label();
  return button;
}

/** Renders the opening section and one section per category that has items. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function renderViewer(root, actions, list) {
  resetViewer();
  const chapters = shelvesFor(list).map((shelf) => buildChapter(shelf, list.ranked));
  const sections = [buildSpotlight(list), ...chapters];
  // The credit goes inside the last section, so it doesn't add a strip below the page.
  if (list.items.some((item) => item.kind === 'show' && item.img.startsWith('z:'))) sections.at(-1).node.append(renderCredit());
  root.replaceChildren(...sections.map((section) => section.node));
  const pause = startMotion(sections);
  actions.replaceChildren(...(pause ? [pause] : []), createOwnLink());
  document.title = headerTitle(list);
}

/** Renders a message page (bad link, old browser) with the Create your own button. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderMessage(root, actions, heading, body) {
  actions.replaceChildren(createOwnLink());
  const box = el('section', 'hero message');
  box.append(el('h1', 'hero-title', heading), el('p', 'hero-intro', body), createOwnLink());
  document.title = 'Favourite Things';
  root.replaceChildren(box);
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderViewerError(root, actions) {
  renderMessage(root, actions, 'This link looks incomplete',
    'It may have been cut off when it was shared. Ask for the link again, or make your own list.');
}

/** Shown when an out-of-date copy of the app opens a link from a newer one. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function renderNewerLinkError(root, actions) {
  renderMessage(root, actions, 'This link needs a newer version of the page',
    'It was made with a newer version of Favourite Things. Refresh the page and it should open.');
}
