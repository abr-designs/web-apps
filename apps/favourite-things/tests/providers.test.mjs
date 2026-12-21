// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSpotifyUrl, parseSteamUrl, lookupSteam, lookupSpotify, searchScreen, searchBooks,
  mapWikipedia, mapOpenLibrary, mapSpotifyOembed, LookupError,
} from '../js/providers.mjs';

/** Fake fetch returning one JSON body. @created Claude (claude-opus-5-5) — 2026-12-21 */
const respond = (body, ok = true) => async () => ({ ok, json: async () => body });

const wikiMovies = { query: { pages: {
  '10': { pageid: 10, index: 2, title: 'Dune (2021 film)', description: 'Film by Denis Villeneuve',
    thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/en/8/8e/Dune_%282021_film%29.jpg?utm_source=x' } },
  '11': { pageid: 11, index: 1, title: 'Dune: Part Two', description: '2024 film by Denis Villeneuve',
    thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/en/5/52/Dune_Part_Two_poster.jpeg' } },
  '12': { pageid: 12, index: 3, title: 'Dune (soundtrack)', description: '2021 film soundtrack album' },
  '13': { pageid: 13, index: 4, title: 'Joshua Oppenheimer', description: 'American filmmaker (born 1974)' },
} } };

const wikiShows = { query: { pages: {
  '20': { pageid: 20, index: 1, title: 'Severance (TV series)', description: 'American television series (2022–present)' },
  '21': { pageid: 21, index: 2, title: 'Cold Harbor (Severance)', description: '10th episode of the 2nd season of Severance' },
} } };

test('parseSpotifyUrl handles intl paths and share params', () => {
  assert.deepEqual(parseSpotifyUrl('https://open.spotify.com/intl-fr/track/4uLU6hMCjMI75M1A2tKUQC?si=abc'), { type: 'track', id: '4uLU6hMCjMI75M1A2tKUQC' });
  assert.deepEqual(parseSpotifyUrl('  open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3 '), { type: 'album', id: '1DFixLWuPkv3KT3TnV35m3' });
  assert.equal(parseSpotifyUrl('https://open.spotify.com/artist/0gxyHStUsqpMadRV0Di1Qt'), null);
  assert.equal(parseSpotifyUrl('https://spotify.link/xyz'), null);
});

test('parseSteamUrl with and without slug', () => {
  assert.deepEqual(parseSteamUrl('https://store.steampowered.com/app/620/Portal_2/'), { id: '620', title: 'Portal 2' });
  assert.deepEqual(parseSteamUrl('store.steampowered.com/app/620'), { id: '620', title: 'Steam app 620' });
  assert.equal(parseSteamUrl('https://example.com/app/1'), null);
});

test('lookupSteam rejects non-Steam links', () => {
  assert.throws(() => lookupSteam('https://example.com/app/1'), (e) => e instanceof LookupError && e.code === 'unsupported-link');
  assert.deepEqual(lookupSteam('https://store.steampowered.com/app/620/Portal_2/'), { kind: 'game', id: '620', title: 'Portal 2', sub: '', img: '', note: '' });
});

test('mapWikipedia filters by kind and cleans titles', () => {
  const movies = mapWikipedia(wikiMovies, 'movie');
  assert.deepEqual(movies.map((m) => [m.id, m.title, m.sub]), [['11', 'Dune: Part Two', '2024'], ['10', 'Dune', '2021']]);
  assert.equal(movies[1].img, 'u:en/8/8e/Dune_%282021_film%29.jpg');
  const shows = mapWikipedia(wikiShows, 'show');
  assert.deepEqual(shows.map((s) => [s.title, s.sub, s.img]), [['Severance', '2022', '']]);
});

test('mapOpenLibrary maps cover and author', () => {
  const [book] = mapOpenLibrary({ docs: [{ key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'], cover_i: 8231856 }] });
  assert.deepEqual(book, { kind: 'book', id: '/works/OL1W', title: 'Dune', sub: 'Frank Herbert', img: '8231856', note: '' });
});

test('mapSpotifyOembed keeps title and compact cover', () => {
  const item = mapSpotifyOembed({ title: 'Never Gonna Give You Up', thumbnail_url: 'https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02255e' }, { type: 'track', id: '4uLU6hMCjMI75M1A2tKUQC' });
  assert.deepEqual(item, { kind: 'song', id: 'track:4uLU6hMCjMI75M1A2tKUQC', title: 'Never Gonna Give You Up', sub: '', img: 'i:ab67616d00001e02255e', note: '' });
});

test('lookup failures reject with LookupError', async () => {
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));
  await assert.rejects(searchBooks('dune', offline), (e) => e instanceof LookupError && e.code === 'network');
  await assert.rejects(searchScreen('dune', 'movie', respond({}, false)), (e) => e.code === 'network');
  await assert.rejects(lookupSpotify('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', offline), (e) => e.code === 'network');
  await assert.rejects(lookupSpotify('https://spotify.link/x', offline), (e) => e.code === 'unsupported-link');
});

test('Spotify lookup with no title is not found', async () => {
  await assert.rejects(lookupSpotify('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', respond({})), (e) => e.code === 'not-found');
});

test('empty search resolves to no results', async () => {
  assert.deepEqual(await searchScreen('zzzz', 'movie', respond({ batchcomplete: '' })), []);
  assert.deepEqual(await searchBooks('zzzz', respond({ docs: [] })), []);
});

test('searchScreen asks Wikipedia with a kind hint', async () => {
  let seen = '';
  await searchScreen('Dune', 'show', async (url) => { seen = url; return { ok: true, json: async () => ({}) }; });
  assert.match(seen, /^https:\/\/en\.wikipedia\.org\/w\/api\.php\?/);
  assert.match(seen, /gsrsearch=Dune%20TV%20series/);
  assert.match(seen, /origin=\*/);
});

test('a lookup that never answers times out as a network error', async () => {
  const hanging = (url, { signal } = {}) => new Promise((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason));
  });
  await assert.rejects(searchBooks('dune', hanging, { timeoutMs: 30 }), (e) => e instanceof LookupError && e.code === 'network');
  await assert.rejects(searchScreen('dune', 'movie', hanging, { timeoutMs: 30 }), (e) => e.code === 'network');
  await assert.rejects(lookupSpotify('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', hanging, { timeoutMs: 30 }), (e) => e.code === 'network');
});
