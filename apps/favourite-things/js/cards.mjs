// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// Builds item cards. Every piece of item text goes in through textContent,
// because a shared list comes from whoever made the link.

import { linkFor, imagesFor, playerFor, titleSize } from './items.mjs';

/** Creates an element with a class and optional text. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const MAX_CROP = 0.2;

/** True when filling a box of this width/height ratio would crop away too much of an image. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function needsFit(width, height, boxRatio) {
  if (!width || !height) return false;
  const ratio = width / height;
  return 1 - Math.min(ratio / boxRatio, boxRatio / ratio) > MAX_CROP;
}

/** Builds the cover shown when an item has no working image: its title. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function titleCover(item) {
  const title = item.title || 'Untitled';
  const cover = el('span', 'title-cover', title);
  cover.dataset.size = titleSize(title);
  return cover;
}

/**
 * Builds the artwork box. It tries each image in turn and ends at a title cover. An image of another shape
 * is shown whole over a blurred copy of itself. `large` asks for the sharpest image.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function renderArt(item, { large = false } = {}) {
  const art = el('div', `art art-${item.kind}`);
  const urls = imagesFor(item, { large });
  if (urls.length === 0) {
    art.append(titleCover(item));
    return art;
  }
  const img = el('img');
  img.alt = item.title || '';
  img.loading = 'lazy';
  img.decoding = 'async';
  let tried = 0;
  img.addEventListener('error', () => {
    tried += 1;
    if (tried < urls.length) img.src = urls[tried];
    else img.replaceWith(titleCover(item));
  });
  img.addEventListener('load', () => {
    if (!needsFit(img.naturalWidth, img.naturalHeight, item.kind === 'song' ? 1 : 2 / 3)) return;
    const backing = el('img', 'art-backing');
    backing.src = img.src;
    backing.alt = '';
    art.classList.add('is-fitted');
    art.prepend(backing);
  }, { once: true });
  img.src = urls[0];
  art.append(img);
  return art;
}

/** Builds the credit TVmaze's licence asks for wherever its images are used. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function renderCredit() {
  const credit = el('p', 'credit', 'Show images from ');
  const link = el('a', '', 'TVmaze');
  link.href = 'https://www.tvmaze.com/';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  credit.append(link);
  return credit;
}

/** Builds a "#n" rank badge. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderRank(rank) {
  const badge = el('span', 'rank', `#${rank}`);
  badge.setAttribute('aria-label', `Rank ${rank}`);
  return badge;
}

/** Builds the read-only card: a link to the item's source with art, title, subtitle and note, and a rank badge when rank > 0. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderCard(item, rank = 0) {
  const card = el('a', `card card-${item.kind}`);
  card.href = linkFor(item);
  card.target = '_blank';
  card.rel = 'noopener noreferrer';
  const art = renderArt(item);
  if (rank > 0) art.append(renderRank(rank));
  card.append(art);
  const body = el('div', 'card-body');
  body.append(el('h3', 'card-title', item.title || 'Untitled'));
  if (item.sub) body.append(el('p', 'card-sub', item.sub));
  if (item.note) body.append(el('p', 'card-note', item.note));
  card.append(body);
  return card;
}

/**
 * Builds a song's read-only card: Spotify's player, which shows the cover, title and artist itself, with the note
 * below. The player isn't allowed to autoplay, so it only starts from a click inside it.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function renderSongCard(item, rank = 0) {
  const card = el('div', 'card card-song');
  const player = el('iframe', 'player');
  player.title = `Spotify player: ${item.title || 'Untitled'}`;
  player.loading = 'lazy';
  // Leaves out "autoplay", which Spotify's own embed code includes. Set before src, which starts the load.
  player.allow = 'encrypted-media; clipboard-write; fullscreen; picture-in-picture';
  player.src = playerFor(item);
  card.append(player);
  if (rank > 0) card.append(renderRank(rank));
  if (item.note) {
    const body = el('div', 'card-body');
    body.append(el('p', 'card-note', item.note));
    card.append(body);
  }
  return card;
}
