// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// The read-only landing page a shared link opens.

import { shelvesFor, headerTitle, spotlightItems, titleSize, backdropsFor } from './items.mjs';
import { el, renderArt, renderCard, renderCredit, renderSongCard } from './cards.mjs';
import { createBackdrop } from './backdrop.mjs';
import { createRotator, STEP_MS } from './rotator.mjs';

const BEST = 'The best of the best';
const PHONE = '(max-width: 720px)';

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
 * Scrolls to a section, gliding unless the visitor prefers less motion.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function scrollToSection(node) {
  node.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** Builds the prompt at the bottom of the opening: "See more" over the top of the next category's name. @created Claude (claude-opus-5-6) — 2026-12-22 */
function buildSeeMore(label, next) {
  const button = el('button', 'see-more');
  button.type = 'button';
  const prompt = el('span', 'see-more-prompt', 'See more ');
  const arrow = el('span', 'see-more-arrow', '↓');
  arrow.setAttribute('aria-hidden', 'true');
  prompt.append(arrow);
  button.append(prompt, el('span', 'see-more-peek', label));
  button.addEventListener('click', () => scrollToSection(next));
  return button;
}

/** Builds a bar that shows how long the focused item has left. @created Claude (claude-opus-5-6) — 2026-12-22 */
function buildProgress() {
  const bar = el('div', 'progress');
  bar.setAttribute('aria-hidden', 'true');
  return bar;
}

/**
 * Builds the large view of an opening item that phones show above the row. Hidden from screen readers and the
 * keyboard, because the row's button for the same item says and does the same.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function buildFeature({ singular, item }, bar, chapter) {
  const feature = el('div', 'spotlight-feature');
  feature.setAttribute('aria-hidden', 'true');
  const text = el('div', 'spotlight-feature-text');
  text.append(el('span', 'spotlight-feature-kind', singular), el('span', 'spotlight-feature-name', item.title || 'Untitled'));
  if (item.sub) text.append(el('span', 'spotlight-feature-sub', item.sub));
  if (bar) text.append(bar);
  feature.append(renderArt(item, { large: true }), text);
  feature.addEventListener('click', () => scrollToSection(chapter.node));
  return feature;
}

/**
 * Builds "The best of the best": a row with the first item of each category. Focus moves along the row, enlarging
 * one item at a time, and the bar under that item fills up until it moves on. Each item leads to its category's
 * section in `chapters`. focus(index) moves the focus.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function buildHighlights(items, chapters) {
  const lead = el('div', 'spotlight-lead');
  lead.append(el('h2', 'spotlight-lead-title', BEST));
  if (items.length > 1) lead.append(el('p', 'spotlight-lead-sub', 'Top pick from each category'));
  // Each item has a bar in the row and one in its large view; the layout shows one of the two.
  const bars = items.map(() => (items.length > 1 ? [buildProgress(), buildProgress()] : []));
  const features = items.map((pick, i) => buildFeature(pick, bars[i][1], chapters[i]));
  const featureBox = el('div', 'spotlight-features');
  featureBox.append(...features);
  const picks = items.map(({ label, singular, item }, i) => {
    const pick = el('button', 'spotlight-pick');
    pick.type = 'button';
    pick.setAttribute('aria-label', `Go to ${label}. Top pick: ${item.title || 'Untitled'}`);
    pick.addEventListener('click', () => scrollToSection(chapters[i].node));
    pick.append(renderArt(item, { large: true }), ...bars[i].slice(0, 1), el('span', 'spotlight-kind', singular), el('span', 'spotlight-name', item.title || 'Untitled'));
    return pick;
  });
  const pickBox = el('div', 'spotlight-picks');
  pickBox.style.setProperty('--count', items.length);
  // Keeps room for the tallest cover, so the page doesn't move when a square one has the focus.
  pickBox.style.setProperty('--tallest', items.some(({ item }) => item.kind !== 'song') ? 1.5 : 1);
  pickBox.append(...picks);
  const node = el('div', 'spotlight-highlights');
  node.style.setProperty('--step', `${STEP_MS}ms`);
  node.append(lead, featureBox, pickBox);
  const focus = (index) => {
    for (const nodes of [picks, features]) nodes.forEach((pick, i) => pick.classList.toggle('is-on', i === index));
    // A new element starts the fill animation again.
    bars.forEach((pair, i) => pair.forEach((bar) => bar.replaceChildren(...(i === index ? [el('div', 'progress-fill')] : []))));
  };
  return { node, picks, focus };
}

/**
 * Builds the opening section: the list title over a banner that steps through the first item of each category, and
 * a See more prompt to the first of `chapters`. A ranked list also gets "The best of the best" under its title.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function buildSpotlight(list, chapters) {
  const node = el('section', 'stage spotlight');
  const backdrop = createBackdrop();
  const text = el('div', 'spotlight-text');
  const title = el('h1', 'spotlight-title', headerTitle(list));
  title.dataset.size = titleSize(headerTitle(list));
  text.append(title);
  if (list.intro) text.append(el('p', 'spotlight-intro', list.intro));
  const items = spotlightItems(list);
  const highlights = list.ranked ? buildHighlights(items, chapters) : null;
  node.append(backdrop.node, el('div', 'stage-fade'), text, ...(highlights ? [highlights.node] : []), buildSeeMore(items[0].label, chapters[0].node));
  const rotator = createRotator(items.length, (index) => {
    backdrop.show(backdropsFor(items[index].item));
    highlights?.focus(index);
  });
  return { node, label: highlights ? BEST : 'Start', rotator, cards: highlights?.picks ?? [], count: items.length };
}

/** Gives an item long enough on screen to read its note. @created Claude (claude-opus-5-6) — 2026-12-23 */
function readingTime(item) {
  return Math.max(STEP_MS, 2000 + (item.note || '').length * 60);
}

/** Builds the text shown beside or below a category's cards while one item is highlighted. @created Claude (claude-opus-5-6) — 2026-12-23 */
function buildNote(item, rank) {
  const note = el('div', 'chapter-note');
  note.append(el('p', 'chapter-note-title', `${rank > 0 ? `#${rank} ` : ''}${item.title || 'Untitled'}`));
  if (item.sub) note.append(el('p', 'chapter-note-sub', item.sub));
  if (item.note) {
    const text = el('p', 'chapter-note-text', item.note);
    text.id = `note-${item.kind}-${rank || item.id}`;
    note.append(text);
  }
  return note;
}

/**
 * Lets a row of cards glide to one of them. onSwipe(index) reports when the visitor scrolls the row instead, with
 * the card nearest the middle.
 * @created Claude (claude-opus-5-6) — 2026-12-23
 */
function createGlide(row, cards, onSwipe) {
  const middle = (card) => card.offsetLeft + card.offsetWidth / 2;
  const nearest = () => {
    const centre = row.scrollLeft + row.clientWidth / 2;
    const gaps = cards.map((card) => Math.abs(middle(card) - centre));
    return gaps.indexOf(Math.min(...gaps));
  };
  // Where the page itself is scrolling the row to, or null. Scroll events don't say who caused them, and the first
  // one can come long after the call, so this holds until the row has moved and then stopped.
  let target = null;
  let quiet = null;
  row.addEventListener('scroll', () => {
    if (target === null) {
      onSwipe(nearest());
      return;
    }
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      const arrived = Math.abs(row.scrollLeft - target) < 2;
      target = null;
      if (!arrived) onSwipe(nearest());
    }, 150);
  }, { passive: true });
  return (index) => {
    const left = Math.min(Math.max(0, middle(cards[index]) - row.clientWidth / 2), row.scrollWidth - row.clientWidth);
    clearTimeout(quiet);
    target = Math.abs(row.scrollLeft - left) < 2 ? null : left;
    if (target !== null) row.scrollTo({ left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
}

/**
 * Builds one category's section: its name over a banner that steps through its items, with the cards below and the
 * highlighted item's note next to them. swipe(index) runs when the visitor scrolls the row of cards.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function buildChapter(shelf, ranked) {
  const node = el('section', 'stage chapter');
  const backdrop = createBackdrop();
  const render = shelf.kind === 'song' ? renderSongCard : renderCard;
  const cards = shelf.items.map((item, i) => render(item, ranked ? i + 1 : 0));
  const row = el('div', 'chapter-row');
  row.append(...cards);
  const notes = shelf.items.map((item, i) => buildNote(item, ranked ? i + 1 : 0));
  notes.forEach((note, i) => {
    const text = note.querySelector('.chapter-note-text');
    if (text) (cards[i].querySelector('iframe') ?? cards[i]).setAttribute('aria-describedby', text.id);
  });
  const noteBox = el('div', 'chapter-notes');
  noteBox.append(...notes);
  const body = el('div', 'chapter-body');
  body.classList.toggle('has-notes', shelf.items.some((item) => item.note));
  body.append(row, noteBox);
  node.append(backdrop.node, el('div', 'stage-fade'), el('h2', 'chapter-title', shelf.label), body);

  const section = { node, label: shelf.label, cards, count: cards.length, row, swipe: () => {} };
  section.glideTo = createGlide(row, cards, (index) => section.swipe(index));
  section.rotator = createRotator(cards.length, (index) => {
    backdrop.show(backdropsFor(shelf.items[index]));
    for (const nodes of [cards, notes]) nodes.forEach((other, i) => other.classList.toggle('is-active', i === index));
    // Moving the row under a pointer, or against a visitor's own swipe, would take the card away from them.
    if (!row.classList.contains('is-held') && !row.classList.contains('is-swiped')) section.glideTo(index);
  }, { msFor: (index) => readingTime(shelf.items[index]) });
  return section;
}

/**
 * Runs each section's rotation while it is on screen, the tab is visible, motion isn't paused and no card in it
 * is hovered or focused. Scrolling a row of cards, or using a player in it, stops that section's rotation until the
 * visitor presses Play motion. Returns the pause button, or null when nothing rotates, and a function that stops it all.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function startMotion(sections) {
  const states = sections.map((section) => ({ ...section, section, onScreen: false, hovered: false, focused: false, swiped: false }));
  const listeners = new AbortController();
  const { signal } = listeners;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = matchMedia(PHONE);

  const sync = (state) => {
    const run = state.onScreen && !state.hovered && !state.focused && !state.swiped && !paused && !document.hidden;
    if (run) state.rotator.start();
    else state.rotator.stop();
    state.node.classList.toggle('is-running', run);
  };
  const syncAll = () => states.forEach(sync);
  const setSwiped = (state, on) => {
    state.swiped = on;
    state.row.classList.toggle('is-swiped', on);
    sync(state);
  };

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
    if (state.row) {
      state.section.swipe = (index) => {
        setSwiped(state, true);
        // Wider screens show several cards at once, so the middle one has no special meaning there.
        if (phone.matches && !state.cards[index].classList.contains('is-active')) state.rotator.goTo(index);
      };
    }
    state.cards.forEach((card, index) => {
      const hold = (key, on) => {
        state[key] = on;
        state.row?.classList.toggle('is-held', state.hovered || state.focused);
        if (on) state.rotator.goTo(index);
        sync(state);
      };
      // In a row of cards a touch is a swipe or a tap, handled below.
      card.addEventListener('pointerenter', (event) => { if (!state.row || event.pointerType !== 'touch') hold('hovered', true); }, { signal });
      card.addEventListener('pointerleave', () => hold('hovered', false), { signal });
      // A mouse click also focuses the card; only keyboard focus should keep holding it.
      card.addEventListener('focus', () => { if (card.matches(':focus-visible')) hold('focused', true); }, { signal });
      card.addEventListener('blur', () => hold('focused', false), { signal });
      if (!state.row) return;
      // Touch has no hover, so the first tap brings up the card's note and the next opens its link.
      card.addEventListener('click', (event) => {
        if (event.pointerType !== 'touch' || card.classList.contains('is-active')) return;
        event.preventDefault();
        setSwiped(state, true);
        state.rotator.goTo(index);
        if (phone.matches) state.glideTo(index);
      }, { signal });
    });
  }
  document.addEventListener('visibilitychange', syncAll, { signal });
  // Clicks inside a player only show here as the page losing focus to it.
  window.addEventListener('blur', () => {
    const state = states.find(({ row }) => row?.contains(document.activeElement));
    if (state) setSwiped(state, true);
  }, { signal });

  const stop = () => {
    listeners.abort();
    observer.disconnect();
    states.forEach((state) => state.rotator.stop());
  };

  if (!states.some((state) => state.count > 1)) return { button: null, stop };
  const button = el('button', 'button');
  button.type = 'button';
  const label = () => { button.textContent = paused ? 'Play motion' : 'Pause motion'; };
  button.addEventListener('click', () => {
    paused = !paused;
    label();
    if (!paused) states.filter((state) => state.row).forEach((state) => setSwiped(state, false));
    syncAll();
  }, { signal });
  label();
  return { button, stop };
}

/**
 * Builds the bars down the left edge, one per section. Each fills as its section scrolls into view, and a click
 * goes to the section. start() begins following the scroll position and returns a function that stops it.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
function buildSectionBars(sections) {
  const node = el('nav', 'section-bars');
  node.setAttribute('aria-label', 'Sections');
  const bars = sections.map((section) => {
    const bar = el('button', 'section-bar');
    bar.type = 'button';
    bar.append(el('span', 'section-bar-label', section.label));
    bar.addEventListener('click', () => scrollToSection(section.node));
    return bar;
  });
  node.append(...bars);
  const update = () => {
    const height = window.innerHeight;
    const boxes = sections.map((section) => section.node.getBoundingClientRect());
    const current = boxes.findLastIndex((box) => box.top <= height / 2);
    bars.forEach((bar, i) => {
      const seen = (height - boxes[i].top) / boxes[i].height;
      bar.style.setProperty('--seen', Math.min(1, Math.max(0, seen)));
      bar.setAttribute('aria-current', String(i === current));
      sections[i].node.classList.toggle('is-current', i === current);
    });
  };
  return {
    node,
    start() {
      const listeners = new AbortController();
      window.addEventListener('scroll', update, { signal: listeners.signal, passive: true });
      window.addEventListener('resize', update, { signal: listeners.signal });
      update();
      return () => listeners.abort();
    },
  };
}

/** Renders the opening section and one section per category that has items. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function renderViewer(root, actions, list) {
  resetViewer();
  const chapters = shelvesFor(list).map((shelf) => buildChapter(shelf, list.ranked));
  const sections = [buildSpotlight(list, chapters), ...chapters];
  // The credit goes inside the last section, so it doesn't add a strip below the page.
  if (list.items.some((item) => item.kind === 'show' && (item.bg.startsWith('z:') || item.img.startsWith('z:')))) sections.at(-1).node.append(renderCredit());
  const bars = buildSectionBars(sections);
  root.replaceChildren(bars.node, ...sections.map((section) => section.node));
  const motion = startMotion(sections);
  const stopBars = bars.start();
  teardown = () => {
    motion.stop();
    stopBars();
  };
  actions.replaceChildren(...(motion.button ? [motion.button] : []), createOwnLink());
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
