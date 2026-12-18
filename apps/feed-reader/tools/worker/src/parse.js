// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// RSS 2.0 and Atom parsing without DOMParser (not available in Workers).

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const value = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value < 0x110000 ? String.fromCodePoint(value) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

function escapeTag(tag) {
  return tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function blocks(xml, tag) {
  const pattern = new RegExp(`<${escapeTag(tag)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeTag(tag)}>`, 'gi');
  return [...xml.matchAll(pattern)].map((match) => match[1]);
}

function text(xml, tag) {
  const pattern = new RegExp(`<${escapeTag(tag)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeTag(tag)}>`, 'i');
  const match = xml.match(pattern);
  if (!match) return '';
  const inner = match[1].trim();
  const cdata = inner.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return cdata ? cdata[1].trim() : decodeEntities(inner).trim();
}

/** Reads the double-quoted attributes of one tag's attribute text into an object. @created Claude (claude-opus-5-5), 2026-12-18 */
export function parseAttrs(text) {
  const found = {};
  for (const [, name, value] of text.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) found[name] = decodeEntities(value);
  return found;
}

function attrs(xml, tag) {
  const pattern = new RegExp(`<${escapeTag(tag)}(\\s[^>]*?)\\/?>`, 'gi');
  return [...xml.matchAll(pattern)].map((match) => parseAttrs(match[1]));
}

// Item links are rendered as links in the page, so only absolute http(s) URLs are kept.
function httpUrl(raw) {
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function isoDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function mediaUrls(xml) {
  const urls = [];
  for (const thumb of attrs(xml, 'media:thumbnail')) if (thumb.url) urls.push(thumb.url);
  for (const content of attrs(xml, 'media:content')) {
    if (content.url && /^(image|video)\//.test(content.medium ? `${content.medium}/` : content.type ?? '')) urls.push(content.url);
  }
  for (const enclosure of attrs(xml, 'enclosure')) {
    if (enclosure.url && /^(image|video)\//.test(enclosure.type ?? '')) urls.push(enclosure.url);
  }
  return [...new Set(urls)];
}

/** Drops the " - Source" ending that aggregators such as Google News append when an item names its <source>. @created Claude (claude-opus-5-5), 2026-12-18 */
function withoutSourceSuffix(title, source) {
  const suffix = ` - ${source}`;
  return source && title.endsWith(suffix) ? title.slice(0, -suffix.length) : title;
}

function parseRssItem(xml) {
  const url = httpUrl(text(xml, 'link'));
  return {
    guid: text(xml, 'guid') || url,
    url,
    title: withoutSourceSuffix(text(xml, 'title'), text(xml, 'source')),
    author: text(xml, 'dc:creator') || text(xml, 'author'),
    published: isoDate(text(xml, 'pubDate') || text(xml, 'dc:date')),
    summaryHtml: text(xml, 'content:encoded') || text(xml, 'description'),
    media: mediaUrls(xml),
  };
}

function parseAtomEntry(xml) {
  const links = attrs(xml, 'link');
  const link = links.find((l) => !l.rel || l.rel === 'alternate') ?? links[0] ?? {};
  const url = httpUrl(link.href ?? '');
  const media = mediaUrls(xml);
  if (/<yt:videoId>/.test(xml) && url) media.unshift(url);
  return {
    guid: text(xml, 'id') || url,
    url,
    title: text(xml, 'title'),
    author: text(blocks(xml, 'author')[0] ?? '', 'name'),
    published: isoDate(text(xml, 'published') || text(xml, 'updated')),
    summaryHtml: text(xml, 'content') || text(xml, 'summary') || text(xml, 'media:description'),
    media: [...new Set(media)],
  };
}

/**
 * Parses an RSS 2.0 or Atom document into plain items. Throws Error('not a feed') for anything else.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export function parseFeed(xml) {
  if (/<rss[\s>]|<rdf:RDF[\s>]/i.test(xml)) return blocks(xml, 'item').map(parseRssItem);
  if (/<feed[\s>]/i.test(xml)) return blocks(xml, 'entry').map(parseAtomEntry);
  throw new Error('not a feed');
}

/**
 * Normalises a URL for duplicate detection: https, no www., no trailing slash, no fragment, no utm_* params.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export function canonicalUrl(raw) {
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return raw.trim();
  }
  url.protocol = 'https:';
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (key.startsWith('utm_')) url.searchParams.delete(key);
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString().replace(/\/(\?|$)/, '$1');
}
