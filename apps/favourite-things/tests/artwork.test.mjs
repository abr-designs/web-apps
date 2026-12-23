// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameTitle, findImages, fillImage, findStills } from '../js/artwork.mjs';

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

/** Runs findStills() for one item and returns its key. @created Claude (claude-opus-5-6) — 2026-12-22 */
async function findStill(item, fetchImpl, wait) {
  let key = '';
  await findStills([item], (_, found) => { key = found; }, { fetchImpl, wait });
  return key;
}

/** Answers each request with the first body whose key is in the URL. @created Claude (claude-opus-5-6) — 2026-12-22 */
const answers = (byText) => async (url) => {
  const key = Object.keys(byText).find((text) => url.includes(text));
  return key ? { ok: true, json: async () => byText[key] } : { ok: false, status: 404 };
};
const claims = (property, value) => ({ claims: { [property]: [{ mainsnak: { datavalue: { value } } }] } });
const page = { query: { pages: { 77: { pageid: 77, pageprops: { wikibase_item: 'Q5' } } } } };

test('movies and searched games find their still through Wikidata', async () => {
  const movie = answers({ 'pageids=77': page, 'entity=Q5&property=P345': claims('P345', 'tt15239678') });
  assert.equal(await findStill(item('movie', 'Dune', '', '', '77'), movie), 'tt15239678');
  const game = answers({ 'pageids=77': page, 'entity=Q5&property=P1733': claims('P1733', '1145350') });
  assert.equal(await findStill(item('game', 'Hades II', '', '', 'w:77'), game), 's:1145350');
  assert.equal(await findStill(item('game', 'Zelda', '', '', 'w:77'), answers({ 'pageids=77': page, 'entity=Q5': { claims: {} } })), '', 'not on Steam');
});

test('a show takes its smallest wide enough TVmaze background', async () => {
  const image = (type, n, width) => ({ type, resolutions: { original: { url: `https://static.tvmaze.com/uploads/images/original_untouched/1/${n}.jpg`, width } } });
  const found = [{ show: { ...tv('Severance', '2022-02-18', 1).show, id: 9 } }];
  const images = [image('poster', 1, 1400), image('background', 2, 3840), image('background', 3, 1920), image('background', 4, 640)];
  assert.equal(await findStill(item('show', 'Severance', '2022'), answers({ 'search/shows': found, 'shows/9/images': images })), 'z:1/3');
  assert.equal(await findStill(item('show', 'Severance', '2022'), answers({ 'search/shows': found, 'shows/9/images': [], 'pageids=1': { query: {} } })), '');
});

test('items without stills ask nothing, and a failed lookup finds none', async () => {
  const never = async () => { throw new Error('asked'); };
  for (const kind of ['song', 'book', 'game']) assert.equal(await findStill(item(kind, 'X', '', '', '620'), never), '');
  assert.equal(await findStill({ ...item('movie', 'X'), bg: 'tt1234567' }, never), '');
  assert.equal(await findStill(item('movie', 'X'), web({}).fetchImpl), '');
});

test('a show without a TVmaze background takes the Metahub one by its IMDb ID', async () => {
  const show = { ...tv('Hal & Harper', '2025-06-26', 1).show, id: 9, externals: { imdb: 'tt30895499' } };
  const onTvmaze = answers({ 'search/shows': [{ show }], 'shows/9/images': [] });
  assert.equal(await findStill(item('show', 'Hal & Harper', '2025'), onTvmaze), 'tt30895499');
  const wikidataOnly = answers({ 'search/shows': [], 'pageids=78': { query: { pages: { 78: { pageid: 78, pageprops: { wikibase_item: 'Q6' } } } } }, 'entity=Q6&property=P345': claims('P345', 'tt1234567') });
  assert.equal(await findStill(item('show', 'Obscure', '2025', '', '78'), wikidataOnly), 'tt1234567');
});

test('stills for many items share one Wikipedia request, and a refusal is waited out', async () => {
  const pages = Object.fromEntries([901, 902, 903].map((n) => [n, { pageid: n, pageprops: { wikibase_item: `Q${n}` } }]));
  const [calls, waits, found] = [[], [], []];
  const fetchImpl = async (url) => {
    calls.push(new URL(url).host);
    if (calls.length === 1) return { ok: false, status: 429, headers: new Headers({ 'Retry-After': '6' }) };
    return { ok: true, json: async () => (url.includes('wikidata') ? claims('P345', `tt0000${url.match(/Q(\d+)/)[1]}`) : { query: { pages } }) };
  };
  const items = [901, 902, 903].map((n) => item('movie', `Film ${n}`, '', '', String(n)));
  await findStills(items, (_, key) => found.push(key), { fetchImpl, wait: async (ms) => { waits.push(ms); } });
  assert.deepEqual(found, ['tt0000901', 'tt0000902', 'tt0000903']);
  assert.deepEqual(waits, [6000]);
  assert.equal(calls.filter((host) => host === 'en.wikipedia.org').length, 2);
});

test('a source that keeps refusing is given up on', async () => {
  const waits = [];
  const refuse = async () => ({ ok: false, status: 429 });
  assert.equal(await findStill(item('show', 'The Bear'), refuse, async (ms) => { waits.push(ms); }), '');
  assert.deepEqual(waits, [5000, 5000, 5000]);
});
