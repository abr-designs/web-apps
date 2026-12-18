// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { parseAttrs } from './parse.js';

/**
 * Lists the feeds in an OPML document; outlines with no xmlUrl (folders) are skipped.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export function parseOpml(xml) {
  const feeds = [];
  for (const [, attributes] of xml.matchAll(/<outline(\s[^>]*?)\/?>/gi)) {
    const attr = parseAttrs(attributes);
    if (!attr.xmlUrl) continue;
    feeds.push({ title: attr.title || attr.text || attr.xmlUrl, url: attr.xmlUrl, siteUrl: attr.htmlUrl ?? '' });
  }
  return feeds;
}
