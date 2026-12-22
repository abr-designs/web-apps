// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// Item rules: which kinds exist, how a shared (untrusted) list is cleaned,
// and how each item's link and image are rebuilt from its kind and ID.

export const KINDS = ['song', 'movie', 'show', 'game', 'book'];
export const KIND_LABELS = { song: 'Songs', movie: 'Movies', show: 'Shows', game: 'Games', book: 'Books' };
const KIND_SINGULAR = { song: 'Song', movie: 'Movie', show: 'Show', game: 'Game', book: 'Book' };

const LIMITS = { name: 60, title: 120, intro: 160, itemTitle: 120, sub: 120, note: 500 };

const VALID_ID = {
  song: /^(track|album|playlist):[A-Za-z0-9]{10,40}$/,
  movie: /^\d{1,15}$/,
  show: /^\d{1,15}$/,
  // A plain number is a Steam app ID; "w:" marks a Wikipedia page ID.
  game: /^(\d{1,10}|w:\d{1,15})$/,
  book: /^\/works\/OL\d+W$/,
};

const WIKI_KEY = /^(?!.*\.\.)[ut]:[A-Za-z0-9._\/%()~-]+$/;
const WIKI_HOSTS = { u: 'https://upload.wikimedia.org/wikipedia/', t: 'https://thumb.wikimedia.org/wikipedia/' };
const VALID_IMG = {
  song: /^(i:[A-Za-z0-9]+|m:[A-Za-z0-9\/]+)$/,
  movie: WIKI_KEY,
  show: WIKI_KEY,
  game: WIKI_KEY,
  book: /^\d{1,12}$/,
};

const TVMAZE_KEY = /^z:(\d{1,6}\/\d{1,10})$/;
// The still behind an item on the shared page. Steam link games need no key: theirs comes from the app ID.
const IMDB_KEY = /^tt\d{7,10}$/;
const VALID_BG = {
  movie: IMDB_KEY,
  show: /^(z:\d{1,6}\/\d{1,10}|tt\d{7,10})$/,
  game: /^s:\d{1,10}$/,
};
const CUSTOM_URL_MAX = 300;
// A named site (so no IP address, localhost or name under it), an optional port, then the path. No user name or password.
const CUSTOM_REST = /^(?![^/]*\.localhost[:/])([a-z0-9-]+\.)+[a-z][a-z0-9-]*(:\d{1,5})?\/[^\s"<>\\]*$/;

/** Turns a pasted image link into an image key, or "" when it isn't a safe https link. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function customImageKey(text) {
  let url;
  try {
    url = new URL(String(text).trim());
  } catch {
    return '';
  }
  url.hash = '';
  const rest = url.href.slice('https://'.length);
  return url.protocol === 'https:' && url.href.length <= CUSTOM_URL_MAX && CUSTOM_REST.test(rest) ? `h:${rest}` : '';
}

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
function isCustomKey(key) {
  return key.startsWith('h:') && customImageKey(`https://${key.slice(2)}`) === key;
}

/** True when an image key is allowed for a kind. @created Claude (claude-opus-5-6) — 2026-12-22 */
function isValidImage(kind, key) {
  return VALID_IMG[kind].test(key) || (kind === 'show' && TVMAZE_KEY.test(key)) || isCustomKey(key);
}

/** Trims and caps a value, returning "" for non-strings. @created Claude (claude-opus-5-5) — 2026-12-21 */
function cleanText(value, max) {
  // The cut can split an emoji; the leftover half would make encodeURIComponent() throw.
  return typeof value === 'string' ? value.trim().slice(0, max).replace(/\p{Surrogate}/gu, '') : '';
}

/** Cleans one raw item, or returns null when its kind or ID is not valid. @created Claude (claude-opus-5-5) — 2026-12-21 */
function sanitizeItem(raw) {
  if (!raw || typeof raw !== 'object' || !KINDS.includes(raw.kind)) return null;
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!VALID_ID[raw.kind].test(id)) return null;
  const img = typeof raw.img === 'string' && isValidImage(raw.kind, raw.img) ? raw.img : '';
  const bg = typeof raw.bg === 'string' && VALID_BG[raw.kind]?.test(raw.bg) ? raw.bg : '';
  return {
    kind: raw.kind,
    id,
    title: cleanText(raw.title, LIMITS.itemTitle),
    sub: cleanText(raw.sub, LIMITS.sub),
    img,
    bg,
    note: cleanText(raw.note, LIMITS.note),
  };
}

/** Returns a safe list from any raw object (a decoded share link or stored draft). @created Claude (claude-opus-5-5) — 2026-12-21 */
export function sanitizeList(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const year = Number.isInteger(source.year) && source.year >= 1900 && source.year <= 2100 ? source.year : new Date().getFullYear();
  const items = Array.isArray(source.items) ? source.items.map(sanitizeItem).filter(Boolean) : [];
  return {
    v: 1,
    name: cleanText(source.name, LIMITS.name),
    year,
    title: cleanText(source.title, LIMITS.title),
    intro: cleanText(source.intro, LIMITS.intro),
    ranked: source.ranked === true,
    items,
  };
}

/** Moves an item by some places within its own category, stopping at the ends; other categories keep their places. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function moveWithinKind(items, item, steps) {
  const slots = items.flatMap((other, i) => (other.kind === item.kind ? [i] : []));
  const order = slots.map((i) => items[i]);
  const from = order.indexOf(item);
  order.splice(from, 1);
  order.splice(Math.max(0, from + steps), 0, item);
  slots.forEach((slot, i) => { items[slot] = order[i]; });
}

/** True for a game added by search, false for one from a Steam link. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function isSearchedGame(item) {
  return item.kind === 'game' && item.id.startsWith('w:');
}

/** Builds the address of the Spotify player for a song item. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function playerFor(item) {
  const [type, id] = item.id.split(':');
  return `https://open.spotify.com/embed/${type}/${id}`;
}

/** Builds the link a viewer opens for an item. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function linkFor(item) {
  switch (item.kind) {
    case 'song': {
      const [type, id] = item.id.split(':');
      return `https://open.spotify.com/${type}/${id}`;
    }
    case 'movie':
      return `https://letterboxd.com/search/films/${encodeURIComponent(item.title || '')}/`;
    case 'show': {
      const year = /^\d{4}$/.test(item.sub || '') ? ` ${item.sub}` : '';
      return `https://www.imdb.com/find/?q=${encodeURIComponent((item.title || '') + year)}&s=tt&ttype=tv`;
    }
    case 'game':
      if (isSearchedGame(item)) return `https://backloggd.com/search/games/${encodeURIComponent(item.title || '')}/`;
      return `https://store.steampowered.com/app/${item.id}/`;
    case 'book':
      return `https://openlibrary.org${item.id}`;
    default:
      return '';
  }
}

/** Expands a Wikimedia image key to its URL; empty when it is not valid. @created Claude (claude-opus-5-6) — 2026-12-22 */
function wikiImages(key) {
  return WIKI_KEY.test(key) ? [WIKI_HOSTS[key[0]] + key.slice(2)] : [];
}

/**
 * Lists the image URLs to try for an item, best first; empty when it has none. `large` asks for the
 * sharpest version, for artwork shown big.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function imagesFor(item, { large = false } = {}) {
  const key = item.img || '';
  if (isCustomKey(key)) return [`https://${key.slice(2)}`];
  switch (item.kind) {
    case 'song':
      if (key.startsWith('i:')) return [`https://i.scdn.co/image/${key.slice(2)}`];
      if (key.startsWith('m:')) return [`https://mosaic.scdn.co/${key.slice(2)}`];
      return [];
    case 'show': {
      const poster = key.match(TVMAZE_KEY);
      if (poster) {
        const sizes = large ? ['original_untouched', 'medium_portrait'] : ['medium_portrait'];
        return sizes.map((size) => `https://static.tvmaze.com/uploads/images/${size}/${poster[1]}.jpg`);
      }
      return wikiImages(key);
    }
    case 'movie':
      return wikiImages(key);
    case 'game': {
      if (key || isSearchedGame(item)) return wikiImages(key);
      return [steamAsset(item.id, `library_600x900${large ? '_2x' : ''}.jpg`), steamAsset(item.id, 'header.jpg')];
    }
    case 'book':
      // Without default=false, a missing cover comes back as a blank image instead of an error.
      return key ? [`https://covers.openlibrary.org/b/id/${key}-L.jpg?default=false`] : [];
    default:
      return [];
  }
}

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
function steamAsset(appId, file) {
  return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/${file}`;
}

/** Expands an item's still to its URL; empty when it has none. @created Claude (claude-opus-5-6) — 2026-12-22 */
function stillsFor(item) {
  const key = item.bg || '';
  if (item.kind === 'game') {
    const appId = isSearchedGame(item) ? key.slice(2) : item.id;
    return appId ? [steamAsset(appId, 'library_hero.jpg')] : [];
  }
  if (key.startsWith('z:')) return [`https://static.tvmaze.com/uploads/images/original_untouched/${key.slice(2)}.jpg`];
  // The small size is 480 pixels wide, which is enough under the blur and about 2% of the next size's download.
  if (key.startsWith('tt')) return [`https://images.metahub.space/background/small/${key}/img`];
  return [];
}

/** Lists the image URLs to try behind an item on the shared page: its still, then its cover. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function backdropsFor(item) {
  return [...stillsFor(item), ...imagesFor(item)];
}

/** Returns a still key for an IMDb ID, or "" when it isn't one. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function imdbStill(id) {
  return IMDB_KEY.test(id) ? id : '';
}

/** True when an item could have a still but none has been found yet. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function needsStill(item) {
  return !item.bg && (item.kind === 'movie' || item.kind === 'show' || isSearchedGame(item));
}

/** Shrinks a source image URL (or Open Library cover id) to the compact key stored in a list; "" when the host is not known. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function compactImage(kind, url) {
  const text = String(url ?? '');
  let match;
  if (kind === 'show' && (match = text.match(/^https:\/\/static\.tvmaze\.com\/uploads\/images\/[a-z_]+\/(\d{1,6}\/\d{1,10})\.jpg$/))) return `z:${match[1]}`;
  switch (kind) {
    case 'song':
      if ((match = text.match(/^https:\/\/(?:i\.scdn\.co|image-cdn-[a-z0-9]+\.spotifycdn\.com)\/image\/([A-Za-z0-9]+)$/))) return `i:${match[1]}`;
      if ((match = text.match(/^https:\/\/mosaic\.scdn\.co\/([A-Za-z0-9\/]+)$/))) return `m:${match[1]}`;
      return '';
    case 'movie':
    case 'show':
    case 'game':
      match = text.match(/^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/([^?#]+)/);
      if (!match) return '';
      return WIKI_KEY.test(`${match[1][0]}:${match[2]}`) ? `${match[1][0]}:${match[2]}` : '';
    case 'book':
      return /^\d{1,12}$/.test(text) ? text : '';
    default:
      return '';
  }
}

/** Returns the page heading: the override when set, else "{Name}'s Favourites of {Year}". @created Claude (claude-opus-5-5) — 2026-12-21 */
export function headerTitle(list) {
  if (list.title) return list.title;
  return list.name ? `${list.name}'s Favourites of ${list.year}` : `Favourites of ${list.year}`;
}

/** Groups items into shelves in kind order, leaving out kinds with no items. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function shelvesFor(list) {
  return KINDS
    .map((kind) => ({ kind, label: KIND_LABELS[kind], items: list.items.filter((i) => i.kind === kind) }))
    .filter((shelf) => shelf.items.length > 0);
}

/** Picks the first item of each shelf, with the shelf's label and its singular form, for the top of the shared page. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function spotlightItems(list) {
  return shelvesFor(list).map(({ kind, label, items }) => ({ label, singular: KIND_SINGULAR[kind], item: items[0] }));
}

/** Sorts a heading into a type size by its length. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function titleSize(title) {
  if (title.length <= 30) return 'short';
  return title.length <= 60 ? 'medium' : 'long';
}
