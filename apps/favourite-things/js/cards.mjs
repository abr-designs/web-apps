// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// Builds item cards. Every piece of item text goes in through textContent,
// because a shared list comes from whoever made the link.

import { linkFor, imageFor, isSearchedGame } from './items.mjs';

/** Creates an element with a class and optional text. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Returns "Album" or "Playlist" for non-track songs, else "". @created Claude (claude-opus-5-5) — 2026-12-21 */
function typeLabel(item) {
  if (item.kind !== 'song') return '';
  const type = item.id.split(':')[0];
  return type === 'album' ? 'Album' : type === 'playlist' ? 'Playlist' : '';
}

/** Names the card and artwork style: the item's kind, or "boxart" for searched games. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function styleKind(item) {
  return isSearchedGame(item) ? 'boxart' : item.kind;
}

/** Builds the artwork box: the image, or a placeholder tile when it is missing or fails. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderArt(item) {
  const art = el('div', `art art-${styleKind(item)}`);
  const placeholder = () => {
    const tile = el('span', 'art-placeholder', (item.title || '?').trim().charAt(0).toUpperCase() || '?');
    const img = art.querySelector('img');
    if (img) img.replaceWith(tile);
    else art.prepend(tile);
    art.classList.add('is-empty');
  };
  const src = imageFor(item);
  if (!src) {
    placeholder();
    return art;
  }
  const img = el('img');
  img.src = src;
  img.alt = item.title || '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', placeholder, { once: true });
  art.append(img);
  return art;
}

/** Builds a "#n" rank badge. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderRank(rank) {
  const badge = el('span', 'rank', `#${rank}`);
  badge.setAttribute('aria-label', `Rank ${rank}`);
  return badge;
}

/** Builds the read-only card: a link to the item's source with art, title, subtitle and note, and a rank badge when rank > 0. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderCard(item, rank = 0) {
  const card = el('a', `card card-${styleKind(item)}`);
  card.href = linkFor(item);
  card.target = '_blank';
  card.rel = 'noopener noreferrer';
  const art = renderArt(item);
  if (rank > 0) art.append(renderRank(rank));
  card.append(art);
  const body = el('div', 'card-body');
  const label = typeLabel(item);
  if (label) body.append(el('span', 'card-type', label));
  body.append(el('h3', 'card-title', item.title || 'Untitled'));
  if (item.sub) body.append(el('p', 'card-sub', item.sub));
  if (item.note) body.append(el('p', 'card-note', item.note));
  card.append(body);
  return card;
}
