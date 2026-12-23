// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// The faded banner behind a section of the shared page.

import { el } from './cards.mjs';

/**
 * Builds a banner that cross-fades between images. It only ever holds two, so a long category stays cheap.
 * show() takes the URLs to try in order. An empty list, or none that load, leaves the plain background.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function createBackdrop() {
  const node = el('div', 'backdrop');
  node.setAttribute('aria-hidden', 'true');
  let [current, spare] = [el('img', 'backdrop-image'), el('img', 'backdrop-image')];
  let wanted = '';
  let untried = [];
  for (const layer of [current, spare]) {
    layer.alt = '';
    layer.decoding = 'async';
    // A layer that was faded out before its image arrived must stay hidden.
    layer.addEventListener('load', () => { if (layer === current && wanted) layer.classList.add('is-on'); });
    layer.addEventListener('error', () => { if (layer === current && untried.length) layer.src = untried.shift(); });
    node.append(layer);
  }
  return {
    node,
    show(urls) {
      if (urls.join(' ') === wanted) return;
      wanted = urls.join(' ');
      untried = [...urls];
      // Reuse a layer that never appeared, so the one still fading out isn't swapped mid-fade.
      if (current.classList.contains('is-on')) [current, spare] = [spare, current];
      spare.classList.remove('is-on');
      if (untried.length) current.src = untried.shift();
    },
  };
}
