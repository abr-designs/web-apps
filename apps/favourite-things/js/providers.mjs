// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// Turns pasted links and search terms into items, using only keyless,
// browser-callable sources: Spotify oEmbed, Wikipedia, and Open Library.
// A Steam link needs no call: it already holds the app ID and name.

import { compactImage } from './items.mjs';

const RESULT_LIMIT = 8;
const TIMEOUT_MS = 10000;

export class LookupError extends Error {
  /** @param {'unsupported-link'|'not-found'|'network'} code @created Claude (claude-opus-5-5) — 2026-12-21 */
  constructor(code) {
    super(code);
    this.name = 'LookupError';
    this.code = code;
  }
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
function makeItem(kind, id, title, sub = '', img = '') {
  return { kind, id, title, sub, img, bg: '', note: '' };
}

/** Reads a Spotify track, album, or playlist link into its type and ID, or null. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function parseSpotifyUrl(text) {
  const match = String(text).trim().match(/^(?:https?:\/\/)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([A-Za-z0-9]{10,40})(?:[/?#].*)?$/i);
  return match ? { type: match[1].toLowerCase(), id: match[2] } : null;
}

/** Reads a Steam store link into its app ID and a title from the name slug, or null. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function parseSteamUrl(text) {
  const match = String(text).trim().match(/^(?:https?:\/\/)?store\.steampowered\.com\/app\/(\d{1,10})(?:\/([^/?#]+))?\/?(?:[?#].*)?$/i);
  if (!match) return null;
  let slugTitle = '';
  try {
    slugTitle = match[2] ? decodeURIComponent(match[2]).replace(/_/g, ' ').trim() : '';
  } catch {
    slugTitle = '';
  }
  return { id: match[1], title: slugTitle || `Steam app ${match[1]}` };
}

/** Fetches JSON, turning any failure into LookupError('network'). @created Claude (claude-opus-5-5) — 2026-12-21 */
export async function getJson(url, fetchImpl, timeoutMs = TIMEOUT_MS) {
  let response;
  try {
    response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new LookupError('network');
  }
  if (!response.ok) throw new LookupError('network');
  try {
    return await response.json();
  } catch {
    throw new LookupError('network');
  }
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
export function mapSpotifyOembed(json, { type, id }) {
  const title = typeof json?.title === 'string' ? json.title : '';
  return makeItem('song', `${type}:${id}`, title, '', compactImage('song', json?.thumbnail_url));
}

/** Looks up a pasted Spotify link through oEmbed. @created Claude (claude-opus-5-5) — 2026-12-21 */
export async function lookupSpotify(text, fetchImpl = fetch, { timeoutMs } = {}) {
  const parsed = parseSpotifyUrl(text);
  if (!parsed) throw new LookupError('unsupported-link');
  const canonical = `https://open.spotify.com/${parsed.type}/${parsed.id}`;
  const json = await getJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(canonical)}`, fetchImpl, timeoutMs);
  const item = mapSpotifyOembed(json, parsed);
  if (!item.title) throw new LookupError('not-found');
  return item;
}

/** Builds a game item from a pasted Steam link, with no network call. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function lookupSteam(text) {
  const parsed = parseSteamUrl(text);
  if (!parsed) throw new LookupError('unsupported-link');
  return makeItem('game', parsed.id, parsed.title);
}

// Wikidata IDs by Wikipedia page ID, kept from searches so finding a still needs one request less.
const entityIds = new Map();

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
function rememberEntities(json) {
  for (const page of Object.values(json?.query?.pages || {})) {
    if (page?.pageprops?.wikibase_item) entityIds.set(String(page.pageid), page.pageprops.wikibase_item);
  }
}

const PAGES_PER_REQUEST = 50;

/** Looks up the Wikidata IDs of Wikipedia pages not seen yet, many per request. @created Claude (claude-opus-5-6) — 2026-12-22 */
export async function loadEntities(pageIds, fetchImpl = fetch) {
  const missing = pageIds.filter((id) => !entityIds.has(id));
  for (let i = 0; i < missing.length; i += PAGES_PER_REQUEST) {
    const ids = missing.slice(i, i + PAGES_PER_REQUEST).join('%7C');
    rememberEntities(await getJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageprops&ppprop=wikibase_item&pageids=${ids}`, fetchImpl));
  }
}

/** Reads one property of a Wikipedia page's Wikidata entry, or "" when it has none. @created Claude (claude-opus-5-6) — 2026-12-22 */
export async function wikidataValue(pageId, property, fetchImpl = fetch) {
  await loadEntities([pageId], fetchImpl);
  const entity = entityIds.get(pageId);
  if (!entity) return '';
  const json = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&origin=*&entity=${entity}&property=${property}`, fetchImpl);
  return json.claims?.[property]?.[0]?.mainsnak?.datavalue?.value ?? '';
}

const MAX_TRIES = 4;
const DEFAULT_WAIT_S = 5;
const MAX_WAIT_S = 30;

/**
 * Wraps fetch for background lookups: when a source says it was asked too often, it waits as long as the source
 * asks and tries again. Each try gets its own time limit, so the wait doesn't use it up.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function patientFetch(fetchImpl, wait = (ms) => new Promise((done) => { setTimeout(done, ms); })) {
  return async (url) => {
    for (let tries = 1; ; tries += 1) {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status !== 429 || tries === MAX_TRIES) return response;
      const seconds = Number(response.headers?.get('Retry-After')) || DEFAULT_WAIT_S;
      await wait(Math.min(seconds, MAX_WAIT_S) * 1000);
    }
  };
}

const KEEP = {
  movie: (d) => /\bfilm\b/i.test(d) && !/filmmaker|soundtrack/i.test(d),
  show: (d) => /(television|TV) (series|miniseries|show)|miniseries/i.test(d) && !/episode|season of|soundtrack/i.test(d),
  // "game" has to be the thing described, so "video game series" and "Character in the video game X" are out.
  game: (d) => /\b(video|computer|browser|mobile|arcade|adventure|role-playing|puzzle|platform|strategy|simulation|shooter|horror|survival) game(?=$|[,;(]| \(| (remake|remaster|expansion|collection|compilation|by|developed|published|released|from|for|based)\b)/i.test(d)
    && !/\b(class|genre|type) of\b|tabletop|soundtrack/i.test(d),
};

const SEARCH_HINT = { movie: 'film', show: 'TV series', game: 'video game' };

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
function firstYear(text) {
  const match = String(text).match(/\b(1[89]\d\d|20\d\d)\b/);
  return match ? match[1] : '';
}

/** Maps a Wikipedia search response to movie, show or game items. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function mapWikipedia(json, kind) {
  const pages = Object.values(json?.query?.pages || {});
  return pages
    .filter((p) => p && typeof p.title === 'string' && KEEP[kind](String(p.description || '')))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .slice(0, RESULT_LIMIT)
    .map((p) => {
      const title = p.title.replace(/\s*\([^)]*\b(film|series|miniseries|game)\b[^)]*\)\s*$/i, '').trim();
      const sub = firstYear(p.description || '') || firstYear(p.title);
      return makeItem(kind, kind === 'game' ? `w:${p.pageid}` : String(p.pageid), title, sub, compactImage(kind, p.thumbnail?.source));
    });
}

/** Searches Wikipedia for movies, shows or games by title. @created Claude (claude-opus-5-5) — 2026-12-21 */
export async function searchScreen(term, kind, fetchImpl = fetch, { timeoutMs } = {}) {
  const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search'
    + `&gsrsearch=${encodeURIComponent(`${term} ${SEARCH_HINT[kind]}`)}&gsrlimit=12`
    + '&prop=pageimages%7Cdescription%7Cpageprops&ppprop=wikibase_item&piprop=thumbnail&pithumbsize=500&pilicense=any';
  const json = await getJson(url, fetchImpl, timeoutMs);
  rememberEntities(json);
  return mapWikipedia(json, kind);
}

/** The movie and show source the editor uses; a TMDB provider can replace it later. */
export const screenProvider = { search: searchScreen };

const LOOKS_LIKE_LINK = /^(https?:\/\/|\S+\.[a-z]{2,}\/)\S*$/i;

/** Searches games by title, or reads a pasted Steam link as the only result. @created Claude (claude-opus-5-6) — 2026-12-22 */
export async function searchGames(term, fetchImpl = fetch, options) {
  if (LOOKS_LIKE_LINK.test(term.trim())) return [lookupSteam(term)];
  return searchScreen(term, 'game', fetchImpl, options);
}

/** Maps an Open Library search response to book items. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function mapOpenLibrary(json) {
  const docs = Array.isArray(json?.docs) ? json.docs : [];
  return docs
    .filter((d) => d && typeof d.key === 'string' && typeof d.title === 'string')
    .slice(0, RESULT_LIMIT)
    .map((d) => makeItem('book', d.key, d.title, Array.isArray(d.author_name) ? String(d.author_name[0] ?? '') : '',
      d.cover_i ? compactImage('book', String(d.cover_i)) : ''));
}

/** Searches Open Library for books by title or author. @created Claude (claude-opus-5-5) — 2026-12-21 */
export async function searchBooks(term, fetchImpl = fetch, { timeoutMs } = {}) {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(term)}`
    + `&fields=key,title,author_name,first_publish_year,cover_i&limit=${RESULT_LIMIT}`;
  return mapOpenLibrary(await getJson(url, fetchImpl, timeoutMs));
}
