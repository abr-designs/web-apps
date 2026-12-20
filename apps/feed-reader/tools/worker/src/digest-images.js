// Created by Claude (claude-opus-5-5)
// Date: 2026-12-20

// Puts each digest story's picture under its headline, taken from the stored items the story links to.

import { canonicalUrl, decodeEntities } from './parse.js';

const IMAGE_MARKUP = /!\[[^\]]*\]\((?:[^()\s]|\([^()\s]*\))*[^)]*\)/g;
const LINK = /\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;

/** Returns the item's first https picture (or YouTube thumbnail), or null. @created Claude (claude-opus-5-5), 2026-12-20 */
export function itemImage(item) {
  for (const url of item.media ?? []) {
    const video = url.match(/youtube\.com\/watch\?v=([\w-]+)/)?.[1];
    if (video) return `https://i.ytimg.com/vi/${video}/hqdefault.jpg`;
    if (/^https:\/\//i.test(url) && !/\.(mp4|webm)(\?|$)/i.test(url)) return url;
  }
  const inSummary = item.summaryHtml?.match(/<img[^>]+src=["'](https:[^"']+)["']/i)?.[1];
  return inSummary ? decodeEntities(inSummary) : null;
}

/**
 * Removes any image already in the Markdown, then adds one line with a picture under every ### headline
 * whose story links to an item that has one.
 * @created Claude (claude-opus-5-5), 2026-12-20
 */
export function addImages(markdown, items) {
  const images = new Map();
  for (const item of items) {
    const image = itemImage(item);
    if (image) images.set(canonicalUrl(item.url), image.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`));
  }
  return markdown
    .replace(IMAGE_MARKUP, '')
    .split(/^(?=\s{0,3}#{1,6}\s)/m)
    .map((block) => {
      if (!/^\s*###\s/.test(block)) return block;
      const image = [...block.matchAll(LINK)].map(([, url]) => images.get(canonicalUrl(url))).find(Boolean);
      return image ? block.replace(/^(\s*###[^\r\n]*)/, (headline) => `${headline}\n![](${image})`) : block;
    })
    .join('');
}
