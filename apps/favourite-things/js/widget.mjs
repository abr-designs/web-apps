// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// The compact view shown inside another site's frame, such as Notion's embed block: one top pick at a time.
// It opens from a share link with "?embed=<colours>" before the "#".

import { headerTitle, linkFor, spotlightItems } from './items.mjs';
import { el, renderArt, renderCredit } from './cards.mjs';
import { createRotator, readingTime } from './rotator.mjs';

/** Turns a share link into the address of its compact view. `colours` is light, dark or device. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function widgetUrl(shareUrl, colours) {
  return shareUrl.replace('#', `?embed=${colours}#`);
}

/** @created Claude (claude-opus-5-6) — 2026-12-23 */
function newTabLink(className, href, text = '') {
  const link = el('a', className, text);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

/** Builds the text beside a pick's cover. @created Claude (claude-opus-5-6) — 2026-12-23 */
function buildText({ singular, item }) {
  const text = el('div', 'widget-text');
  const title = el('h2', 'widget-name');
  title.append(newTabLink('', linkFor(item), item.title || 'Untitled'));
  text.append(el('p', 'widget-kind', item.sub ? `${singular} · ${item.sub}` : singular), title);
  if (item.note) text.append(el('p', 'widget-note', item.note));
  return text;
}

let stopMotion = () => {};

/**
 * Renders the compact view. It moves on by itself, waits while someone points at it or tabs into it, and stays
 * put once they pick a cover.
 * @created Claude (claude-opus-5-6) — 2026-12-23
 */
export function renderWidget(root, list) {
  stopMotion();
  const picks = spotlightItems(list);
  const node = el('section', 'widget');
  const head = el('header', 'widget-head');
  head.append(el('h1', 'widget-title', headerTitle(list)), newTabLink('widget-link', `${location.pathname}${location.hash}`, 'See the full list'));

  const covers = picks.map(({ item }) => {
    // The title beside it is the same link, so this one is left out for the keyboard and screen readers.
    const cover = newTabLink('widget-cover', linkFor(item));
    cover.tabIndex = -1;
    cover.setAttribute('aria-hidden', 'true');
    cover.append(renderArt(item));
    return cover;
  });
  const texts = picks.map(buildText);
  let rotator = null;
  let picked = false;
  const thumbs = picks.map(({ singular, item }, i) => {
    const thumb = el('button', 'widget-thumb');
    thumb.type = 'button';
    thumb.setAttribute('aria-label', `${singular}: ${item.title || 'Untitled'}`);
    thumb.append(renderArt(item));
    thumb.addEventListener('click', () => {
      picked = true;
      rotator.stop();
      rotator.goTo(i);
    });
    return thumb;
  });
  const [coverBox, textBox, thumbBox] = ['widget-covers', 'widget-texts', 'widget-thumbs'].map((name) => el('div', name));
  coverBox.append(...covers);
  textBox.append(...texts);
  if (picks.length > 1) thumbBox.append(...thumbs);
  const side = el('div', 'widget-side');
  side.append(textBox, thumbBox);
  if (picks.some(({ item }) => item.img.startsWith('z:'))) side.append(renderCredit());
  const body = el('div', 'widget-body');
  body.append(coverBox, side);
  node.append(head, body);
  root.replaceChildren(node);
  document.title = headerTitle(list);

  rotator = createRotator(picks.length, (index) => {
    for (const nodes of [covers, texts]) nodes.forEach((other, i) => other.classList.toggle('is-on', i === index));
    thumbs.forEach((thumb, i) => thumb.setAttribute('aria-pressed', String(i === index)));
  }, { msFor: (index) => readingTime(picks[index].item) });
  rotator.goTo(0);

  const listeners = new AbortController();
  const { signal } = listeners;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hovered = false;
  let focused = false;
  const sync = () => {
    if (still || picked || hovered || focused || document.hidden) rotator.stop();
    else rotator.start();
  };
  // A touch has no hover to end, so only a mouse or pen holds it.
  node.addEventListener('pointerenter', (event) => { hovered = event.pointerType !== 'touch'; sync(); }, { signal });
  node.addEventListener('pointerleave', () => { hovered = false; sync(); }, { signal });
  node.addEventListener('focusin', () => { focused = true; sync(); }, { signal });
  node.addEventListener('focusout', () => { focused = false; sync(); }, { signal });
  document.addEventListener('visibilitychange', sync, { signal });
  sync();
  stopMotion = () => {
    listeners.abort();
    rotator.stop();
  };
}

/** Shows a short message in the frame when the list can't be opened. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function renderWidgetMessage(root, text) {
  stopMotion();
  document.title = 'Favourite Things';
  root.replaceChildren(el('p', 'widget-message', text));
}
