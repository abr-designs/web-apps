// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// Writes the HTML someone pastes into another site: a banner with the list's title and the first cover of
// each category. Everything is styled inline, because many sites strip scripts, iframes and stylesheets.

import { headerTitle, imagesFor, spotlightItems } from './items.mjs';
import { imageLoads } from './artwork.mjs';

// The first two repeat the colours in css/style.css, which a page elsewhere can't read.
export const EMBED_COLOURS = {
  light: { label: 'Light', surface: '#FFFFFF', text: '#1E2B24', muted: '#66756C', link: '#2E7D5B', border: '#D9DDDA', tile: '#DCE7DF' },
  dark: { label: 'Dark', surface: '#1A261F', text: '#E7EFE9', muted: '#93A399', link: '#5CC092', border: '#33403A', tile: '#24352B' },
  blend: { label: 'Blend in', surface: 'transparent', text: 'inherit', muted: 'inherit;opacity:.75', link: 'inherit', border: 'rgba(128,128,128,.4)', tile: 'rgba(128,128,128,.25)' },
};

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** @created Claude (claude-opus-5-6) — 2026-12-23 */
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

/** True for images that need TVmaze's credit. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function isTvmazeImage(src) {
  return src.startsWith('https://static.tvmaze.com/');
}

/**
 * Picks the first item of each category with the first of its images that loads, or "" when none does.
 * Pasted HTML has no script to try another image later.
 * @created Claude (claude-opus-5-6) — 2026-12-23
 */
export function findCovers(list, loads = imageLoads) {
  return Promise.all(spotlightItems(list).map(async ({ item }) => {
    for (const src of imagesFor(item)) {
      if (await loads(src)) return { item, src };
    }
    return { item, src: '' };
  }));
}

/** Builds one cover, or a tile with the item's title when it has no image. @created Claude (claude-opus-5-6) — 2026-12-23 */
function coverHtml({ item, src }, colours) {
  const title = escapeHtml(item.title || 'Untitled');
  const box = `box-sizing:border-box;flex:0 1 54px;width:54px;min-width:0;height:auto;aspect-ratio:${item.kind === 'song' ? '1' : '2/3'};margin:0;border-radius:6px`;
  if (src) return `<img src="${escapeHtml(src)}" alt="${title}" title="${title}" loading="lazy" referrerpolicy="no-referrer" style="${box};display:block;object-fit:cover">`;
  return `<span title="${title}" style="${box};display:block;overflow:hidden;padding:4px;font-size:10px;line-height:1.2;overflow-wrap:anywhere;color:${colours.text};background:${colours.tile}">${title}</span>`;
}

/** Writes the banner on one line, because some editors turn line breaks into gaps. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function embedHtml(list, url, covers, colourName) {
  const colours = EMBED_COLOURS[colourName];
  const link = `href="${escapeHtml(url)}" target="_blank" rel="noopener"`;
  const small = `margin-top:4px;font-size:14px;color:${colours.muted}`;
  const fromTvmaze = covers.some(({ src }) => isTvmazeImage(src));
  return [
    `<div style="box-sizing:border-box;max-width:600px;display:flex;flex-wrap:wrap;align-items:center;gap:16px;padding:18px;border:1px solid ${colours.border};border-radius:12px;background:${colours.surface};color:${colours.text};font-family:inherit;line-height:1.4;text-align:left">`,
    '<div style="flex:1 1 200px;min-width:0;overflow-wrap:anywhere">',
    `<div style="font-size:19px;font-weight:700;line-height:1.25">${escapeHtml(headerTitle(list))}</div>`,
    list.intro ? `<div style="${small}">${escapeHtml(list.intro)}</div>` : '',
    `<div style="margin-top:10px;font-size:14px;font-weight:600"><a ${link} style="color:${colours.link};text-decoration:underline">See the full list</a></div>`,
    // TVmaze's licence asks for this wherever its images are used.
    fromTvmaze ? `<div style="margin-top:8px;font-size:11px;color:${colours.muted}">Show image from <a href="https://www.tvmaze.com/" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">TVmaze</a></div>` : '',
    '</div>',
    `<a ${link} style="display:flex;flex:0 1 auto;min-width:0;align-items:center;gap:6px;color:inherit;text-decoration:none">`,
    ...covers.map((cover) => coverHtml(cover, colours)),
    '</a></div>',
  ].join('');
}
