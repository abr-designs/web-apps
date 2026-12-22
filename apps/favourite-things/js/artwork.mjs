// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// Finds images for items that are missing one, or whose usual source gives a poor one.
// A match needs the same title, and a close year or the same author, because a wrong image is worse than none.

import { compactImage, imagesFor, imdbStill, isSearchedGame, linkFor, needsStill } from './items.mjs';
import { getJson, loadEntities, lookupSpotify, patientFetch, searchBooks, searchScreen, wikidataValue } from './providers.mjs';

const MAX_IMAGES = 8;
const LOAD_TIMEOUT_MS = 10000;

/** Reduces a title to what sets it apart. Marks other than accents stay (が is not か), and so do + and # (C++ is not C). @created Claude (claude-opus-5-6) — 2026-12-22 */
function plain(text) {
  return String(text).normalize('NFKD').toLowerCase().replace(/&/g, 'and')
    .replace(/[\u0300-\u036f\ufe00-\ufe0f]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}+#]/gu, '');
}

/** Compares titles, ignoring case, accents and punctuation other than + and #. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function sameTitle(a, b) {
  return plain(a) !== '' && plain(a) === plain(b);
}

/** Reads the first four-digit year in a text, or 0. @created Claude (claude-opus-5-6) — 2026-12-22 */
function yearOf(text) {
  return Number(String(text ?? '').match(/\b\d{4}\b/)?.[0] ?? 0);
}

/** True when either year is unknown or they are at most one apart. @created Claude (claude-opus-5-6) — 2026-12-22 */
function closeYear(a, b) {
  const [x, y] = [yearOf(a), yearOf(b)];
  return !x || !y || Math.abs(x - y) <= 1;
}

/** Finds the TVmaze shows with an item's title. @created Claude (claude-opus-5-6) — 2026-12-22 */
async function tvmazeShows(item, fetchImpl) {
  const json = await getJson(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(item.title)}`, fetchImpl);
  return (Array.isArray(json) ? json : [])
    .map((result) => result?.show)
    .filter((show) => show && sameTitle(show.name, item.title));
}

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
function tvmazeKey(show) {
  return compactImage('show', show.image?.medium);
}

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
async function tvmazeImages(item, fetchImpl) {
  return (await tvmazeShows(item, fetchImpl)).filter((show) => closeYear(show.premiered, item.sub)).map(tvmazeKey);
}

/**
 * Finds the TVmaze show that is clearly the item, or null. It is strict because nobody checks the result:
 * the one show from the item's exact year, or the only show with that title.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
async function certainTvmazeShow(item, fetchImpl) {
  const shows = await tvmazeShows(item, fetchImpl);
  const year = yearOf(item.sub);
  const exact = shows.filter((show) => year && yearOf(show.premiered) === year);
  const candidates = exact.length ? exact : shows;
  return candidates.length === 1 && closeYear(candidates[0].premiered, item.sub) ? candidates[0] : null;
}

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
async function certainTvmazeImage(item, fetchImpl) {
  const show = await certainTvmazeShow(item, fetchImpl);
  return show ? [tvmazeKey(show)] : [];
}

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
async function wikipediaImages(item, fetchImpl) {
  const found = await searchScreen(item.title, item.kind, fetchImpl);
  return found.filter((match) => sameTitle(match.title, item.title) && closeYear(match.sub, item.sub)).map((match) => match.img);
}

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
async function bookImages(item, fetchImpl) {
  const found = await searchBooks(`${item.title} ${item.sub}`.trim(), fetchImpl);
  return found
    .filter((match) => sameTitle(match.title, item.title) && (!item.sub || !match.sub || sameTitle(match.sub, item.sub)))
    .map((match) => match.img);
}

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
async function spotifyImages(item, fetchImpl) {
  return [(await lookupSpotify(linkFor(item), fetchImpl)).img];
}

const SOURCES = {
  song: [spotifyImages],
  movie: [wikipediaImages],
  show: [tvmazeImages, wikipediaImages],
  game: [wikipediaImages],
  book: [bookImages],
};

/** Runs a source, treating any failure as no images. @created Claude (claude-opus-5-6) — 2026-12-22 */
async function tryImages(source, item, fetchImpl) {
  try {
    return (await source(item, fetchImpl)).filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Lists the image keys found for an item, best first. For a Steam game, "" stands for Steam's own art.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export async function findImages(item, fetchImpl = fetch) {
  const found = await Promise.all(SOURCES[item.kind].map((source) => tryImages(source, item, fetchImpl)));
  const own = item.kind === 'game' && !isSearchedGame(item) ? [''] : [];
  return [...new Set([...own, ...found.flat()])].slice(0, MAX_IMAGES);
}

/** Resolves true once an image URL loads in the browser. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function imageLoads(url) {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(false), LOAD_TIMEOUT_MS);
    const settle = (ok) => { clearTimeout(timer); resolve(ok); };
    img.addEventListener('load', () => settle(true), { once: true });
    img.addEventListener('error', () => settle(false), { once: true });
    img.src = url;
  });
}

/** True when any of an item's images loads. @created Claude (claude-opus-5-6) — 2026-12-22 */
export async function hasWorkingImage(item, loads = imageLoads) {
  for (const url of imagesFor(item)) {
    if (await loads(url)) return true;
  }
  return false;
}

/** Picks a better image key for a newly added item, or "" to keep what it has. @created Claude (claude-opus-5-6) — 2026-12-22 */
export async function fillImage(item, { fetchImpl = fetch, loads = imageLoads } = {}) {
  let source = null;
  if (item.kind === 'show') source = certainTvmazeImage;
  else if (item.kind === 'book' && !item.img) source = bookImages;
  else if (item.kind === 'game' && !isSearchedGame(item) && !(await hasWorkingImage(item, loads))) source = wikipediaImages;
  if (!source) return '';
  for (const img of await tryImages(source, item, fetchImpl)) {
    if (await hasWorkingImage({ ...item, img }, loads)) return img;
  }
  return '';
}

const MIN_STILL_WIDTH = 1280;

const IMDB_ID = 'P345';
const STEAM_APP_ID = 'P1733';

/** Finds a show's background image on TVmaze, taking the smallest that is wide enough because they run up to 4K. @created Claude (claude-opus-5-6) — 2026-12-22 */
async function tvmazeStill(show, fetchImpl) {
  const images = await getJson(`https://api.tvmaze.com/shows/${show.id}/images`, fetchImpl);
  const stills = images
    .filter((image) => image.type === 'background' && image.resolutions.original.width >= MIN_STILL_WIDTH)
    .map((image) => image.resolutions.original)
    .sort((a, b) => a.width - b.width);
  return stills.length ? compactImage('show', stills[0].url) : '';
}

/** Finds a show's still on TVmaze, or on Metahub when TVmaze has none. @created Claude (claude-opus-5-6) — 2026-12-22 */
async function showStill(item, fetchImpl) {
  const show = await certainTvmazeShow(item, fetchImpl);
  const still = show ? await tvmazeStill(show, fetchImpl) : '';
  return still || imdbStill(show?.externals?.imdb || await wikidataValue(item.id, IMDB_ID, fetchImpl));
}

/**
 * Finds the key of the still shown behind an item on the shared page, or "" when there is none.
 * It isn't checked for loading: the shared page falls back to the cover.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
async function findStill(item, fetchImpl) {
  try {
    if (item.kind === 'show') return await showStill(item, fetchImpl);
    if (item.kind === 'movie') return imdbStill(await wikidataValue(item.id, IMDB_ID, fetchImpl));
    const appId = await wikidataValue(item.id.slice(2), STEAM_APP_ID, fetchImpl);
    return appId && `s:${appId}`;
  } catch {
    return '';
  }
}

/**
 * Finds stills for the items that lack one, calling found(item, key) for each. One item at a time, waiting when a
 * source asks for it, because Wikipedia refuses after about ten quick requests.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export async function findStills(items, found, { fetchImpl = fetch, wait } = {}) {
  const lacking = items.filter(needsStill);
  const patient = patientFetch(fetchImpl, wait);
  const pageIds = lacking.filter((item) => item.kind !== 'show').map((item) => item.id.replace('w:', ''));
  // When this fails, each item asks for its own.
  await loadEntities(pageIds, patient).catch(() => {});
  for (const item of lacking) {
    const key = await findStill(item, patient);
    if (key) found(item, key);
  }
}
