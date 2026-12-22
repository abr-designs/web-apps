// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// The faded banner behind a section of the shared page.

import { el } from './cards.mjs';

/**
 * Builds a banner that cross-fades between images. It only ever holds two, so a long category stays cheap.
 * show("") or an image that fails to load leaves the plain background.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function createBackdrop() {
  const node = el('div', 'backdrop');
  node.setAttribute('aria-hidden', 'true');
  let [current, spare] = [el('img', 'backdrop-image'), el('img', 'backdrop-image')];
  let currentUrl = '';
  for (const layer of [current, spare]) {
    layer.alt = '';
    layer.decoding = 'async';
    // A layer that was faded out before its image arrived must stay hidden.
    layer.addEventListener('load', () => { if (layer === current && currentUrl) layer.classList.add('is-on'); });
    node.append(layer);
  }
  return {
    node,
    show(url) {
      if (url === currentUrl) return;
      currentUrl = url;
      // Reuse a layer that never appeared, so the one still fading out isn't swapped mid-fade.
      if (current.classList.contains('is-on')) [current, spare] = [spare, current];
      spare.classList.remove('is-on');
      if (url) current.src = url;
    },
  };
}
