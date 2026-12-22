// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameTitle, findImages, fillImage } from '../js/artwork.mjs';

const poster = (n) => ({ medium: `https://static.tvmaze.com/uploads/images/medium_portrait/${n}/${n}.jpg` });
const tv = (name, premiered, n) => ({ show: { name, premiered, image: n ? poster(n) : null } });
const wiki = (title, description, file) => ({
  query: { pages: { 1: { pageid: 1, index: 1, title, description, thumbnail: { source: `https://upload.wikimedia.org/wikipedia/en/a/a6/${file}` } } } },
});

/** Fakes fetch by host; a missing host fails and a number is an HTTP status. @created Claude (claude-opus-5-6) — 2026-12-22 */
function web(byHost) {
  const calls = [];
  const fetchImpl = async (url) => {
    const { host } = new URL(url);
    calls.push(host);
    const body = byHost[host];
    if (body === undefined) throw new TypeError('offline');
    return typeof body === 'number' ? { ok: false, status: body } : { ok: true, json: async () => body };
  };
  return { fetchImpl, calls };
}
const item = (kind, title, sub = '', img = '', id = '1') => ({ kind, id, title, sub, img, note: '' });
const loads = async () => true;

test('titles match without case, accents or punctuation', () => {
  assert.ok(sameTitle('Dune: Part Two', 'dune part two'));
  assert.ok(sameTitle('Pokémon', 'POKEMON'));
  assert.ok(sameTitle('Law & Order', 'Law and Order'));
  assert.ok(sameTitle('進撃の巨人', '進撃の巨人'));
  assert.equal(sameTitle('The Bear', 'Little Bear'), false);
  assert.equal(sameTitle('!!!', '???'), false);
  assert.equal(sameTitle('C++', 'C'), false);
  assert.equal(sameTitle('C#', 'C'), false);
  assert.equal(sameTitle('が', 'か'), false);
  assert.ok(sameTitle('I ❤️ NY', 'I ❤ NY'));
});

test('a show takes the TVmaze poster over its Wikipedia image', async () => {
  const { fetchImpl } = web({ 'api.tvmaze.com': [tv('Little Bear', '1995-01-01', 1), tv('The Bear', '2022-06-23', 2)] });
  assert.equal(await fillImage(item('show', 'The Bear', '', 'u:en/a/a6/Card.jpg'), { fetchImpl, loads }), 'z:2/2');
});

test('a show only takes a poster that is clearly its own', async () => {
  const fill = (shows, year) => fillImage(item('show', 'The Bridge', year), { fetchImpl: web({ 'api.tvmaze.com': shows }).fetchImpl, loads });
  const [canada, nordic, undated] = [tv('The Bridge', '2010-07-05', 1), tv('The Bridge', '2011-09-21', 2), tv('The Bridge', null, 3)];
  assert.equal(await fill([canada, nordic], '2011'), 'z:2/2', 'the exact year wins over an earlier, close one');
  assert.equal(await fill([undated, nordic], '2011'), 'z:2/2', 'the exact year wins over an undated one');
  assert.equal(await fill([canada, nordic], '2012'), '', 'several shows and no exact year');
  assert.equal(await fill([canada, nordic], ''), '', 'several shows and no year to go by');
  assert.equal(await fill([nordic, tv('The Bridge', '2011-01-01', 4)], '2011'), '', 'two shows from the same year');
  assert.equal(await fill([nordic], '2012'), 'z:2/2', 'the only one, a year apart');
  assert.equal(await fill([nordic], ''), 'z:2/2', 'the only one');
  assert.equal(await fill([nordic], '2013'), '', 'the only one, but too far apart');
});

test('a book without a cover takes one from another edition by the same author', async () => {
  const docs = [
    { key: '/works/OL1W', title: 'Orbital', author_name: ['Samantha Harvey'] },
    { key: '/works/OL2W', title: 'Orbital', author_name: ['Someone Else'], cover_i: 5 },
    { key: '/works/OL3W', title: 'Orbital', author_name: ['Samantha Harvey'], cover_i: 7 },
  ];
  const { fetchImpl, calls } = web({ 'openlibrary.org': { docs } });
  assert.equal(await fillImage(item('book', 'Orbital', 'Samantha Harvey'), { fetchImpl, loads }), '7');
  assert.equal(await fillImage(item('book', 'Orbital', 'Samantha Harvey', '9'), { fetchImpl, loads }), '');
  assert.equal(calls.length, 1);
});

test('a Steam game asks Wikipedia only when both Steam images fail', async () => {
  const { fetchImpl, calls } = web({ 'en.wikipedia.org': wiki('Peak (video game)', '2025 video game', 'Peak.png') });
  const game = item('game', 'PEAK', '', '', '3527290');
  assert.equal(await fillImage(game, { fetchImpl, loads: async (url) => url.endsWith('header.jpg') }), '');
  assert.equal(calls.length, 0);
  assert.equal(await fillImage(game, { fetchImpl, loads: async (url) => !url.includes('steam') }), 'u:en/a/a6/Peak.png');
});

test('a failed lookup or an image that does not load keeps the current image', async () => {
  assert.equal(await fillImage(item('show', 'The Bear'), { fetchImpl: web({ 'api.tvmaze.com': 429 }).fetchImpl, loads }), '');
  assert.equal(await fillImage(item('show', 'The Bear'), { fetchImpl: web({}).fetchImpl, loads }), '');
  const { fetchImpl } = web({ 'api.tvmaze.com': [tv('The Bear', '2022-06-23', 2)] });
  assert.equal(await fillImage(item('show', 'The Bear'), { fetchImpl, loads: async () => false }), '');
});

test('findImages lists matches in order without repeats, even when a source fails', async () => {
  const wikiShow = wiki('The Bear (TV series)', 'American television series', 'Card.jpg');
  const both = web({ 'api.tvmaze.com': [tv('The Bear', '2022-06-23', 2), tv('The Bear', '2022-06-23', 2)], 'en.wikipedia.org': wikiShow });
  assert.deepEqual(await findImages(item('show', 'The Bear'), both.fetchImpl), ['z:2/2', 'u:en/a/a6/Card.jpg']);
  const one = web({ 'api.tvmaze.com': 500, 'en.wikipedia.org': wikiShow });
  assert.deepEqual(await findImages(item('show', 'The Bear'), one.fetchImpl), ['u:en/a/a6/Card.jpg']);
  assert.deepEqual(await findImages(item('show', 'The Bear'), web({}).fetchImpl), []);
});

test('findImages offers the original source again for songs and Steam games', async () => {
  const song = item('song', 'Song', '', 'h:example.com/a.png', 'track:4uLU6hMCjMI75M1A2tKUQC');
  const { fetchImpl } = web({ 'open.spotify.com': { title: 'Song', thumbnail_url: 'https://i.scdn.co/image/abc' } });
  assert.deepEqual(await findImages(song, fetchImpl), ['i:abc']);
  assert.deepEqual(await findImages(item('game', 'Portal 2', '', 'h:example.com/a.png', '620'), web({}).fetchImpl), ['']);
});
