// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeList, backdropsFor, linkFor, playerFor, imagesFor, customImageKey, compactImage, moveWithinKind, headerTitle, shelvesFor, spotlightItems, titleSize, KINDS } from '../js/items.mjs';

/** The first image URL tried for an item. @created Claude (claude-opus-5-6) — 2026-12-22 */
const imageFor = (item) => imagesFor(item)[0] ?? '';

test('drops items with unknown kind or bad id', () => {
  const l = sanitizeList({ v: 1, items: [{ kind: 'game', id: 'javascript:alert(1)' }, { kind: 'virus', id: '1' }, { kind: 'game', id: '620', title: 'Portal 2' }] });
  assert.deepEqual(l.items.map((i) => i.id), ['620']);
});

test('foreign or malformed image keys are cleared', () => {
  assert.equal(sanitizeList({ v: 1, items: [{ kind: 'book', id: '/works/OL1W', img: '"><script>' }] }).items[0].img, '');
  assert.equal(sanitizeList({ v: 1, items: [{ kind: 'song', id: 'track:aaaaaaaaaaaa', img: 'x:evil' }] }).items[0].img, '');
});

test('non-string text fields become empty and HTML stays as text', () => {
  const item = sanitizeList({ v: 1, items: [{ kind: 'game', id: '620', title: { a: 1 }, note: '<b>hi</b>' }] }).items[0];
  assert.equal(item.title, '');
  assert.equal(item.note, '<b>hi</b>');
});

test('caps note length at 500', () => {
  const item = sanitizeList({ v: 1, items: [{ kind: 'game', id: '620', note: 'a'.repeat(600) }] }).items[0];
  assert.equal(item.note.length, 500);
});

test('invalid year falls back to the current year', () => {
  assert.equal(sanitizeList({ v: 1, year: 'soon', items: [] }).year, new Date().getFullYear());
  assert.equal(sanitizeList({ v: 1, year: 2025, items: [] }).year, 2025);
});

test('linkFor builds each kind', () => {
  assert.equal(linkFor({ kind: 'song', id: 'track:4uLU6hMCjMI75M1A2tKUQC' }), 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
  assert.equal(linkFor({ kind: 'movie', id: '1', title: 'Dune: Part Two' }), 'https://letterboxd.com/search/films/Dune%3A%20Part%20Two/');
  assert.equal(linkFor({ kind: 'show', id: '1', title: 'Severance', sub: '2022' }), 'https://www.imdb.com/find/?q=Severance%202022&s=tt&ttype=tv');
  assert.equal(linkFor({ kind: 'game', id: '620' }), 'https://store.steampowered.com/app/620/');
  assert.equal(linkFor({ kind: 'book', id: '/works/OL45804W' }), 'https://openlibrary.org/works/OL45804W');
});

test('playerFor builds the Spotify player address for each type', () => {
  assert.equal(playerFor({ kind: 'song', id: 'track:4uLU6hMCjMI75M1A2tKUQC' }), 'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
  assert.equal(playerFor({ kind: 'song', id: 'album:4aawyAB9vmqN3uQ7FjRGTy' }), 'https://open.spotify.com/embed/album/4aawyAB9vmqN3uQ7FjRGTy');
});

test('compactImage and imageFor round trip Wikipedia images', () => {
  const k = compactImage('movie', 'https://upload.wikimedia.org/wikipedia/en/5/52/Dune_Part_Two_poster.jpeg?utm_source=en.wikipedia.org');
  assert.equal(k, 'u:en/5/52/Dune_Part_Two_poster.jpeg');
  assert.equal(imageFor({ kind: 'movie', img: k }), 'https://upload.wikimedia.org/wikipedia/en/5/52/Dune_Part_Two_poster.jpeg');
  const t = compactImage('show', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d7/The_Bear_Title_Card.jpg/500px-The_Bear_Title_Card.jpg?x=1');
  assert.equal(t, 't:commons/thumb/d/d7/The_Bear_Title_Card.jpg/500px-The_Bear_Title_Card.jpg');
  assert.equal(imageFor({ kind: 'show', img: t }), 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d7/The_Bear_Title_Card.jpg/500px-The_Bear_Title_Card.jpg');
});

test('Wikipedia image keys reject other hosts and parent paths', () => {
  assert.equal(compactImage('movie', 'https://evil.example/wikipedia/en/x.jpg'), '');
  assert.equal(sanitizeList({ v: 1, items: [{ kind: 'movie', id: '1', img: 'u:../../x' }] }).items[0].img, '');
  assert.equal(sanitizeList({ v: 1, items: [{ kind: 'movie', id: '1', img: 'u:en/8/8e/Dune_%282021_film%29.jpg' }] }).items[0].img, 'u:en/8/8e/Dune_%282021_film%29.jpg');
});

test('compactImage handles both Spotify hosts and rejects others', () => {
  assert.equal(compactImage('song', 'https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02abc'), 'i:ab67616d00001e02abc');
  assert.equal(compactImage('song', 'https://i.scdn.co/image/ab67616d00001e02abc'), 'i:ab67616d00001e02abc');
  assert.equal(compactImage('song', 'https://mosaic.scdn.co/640/ab1ab2'), 'm:640/ab1ab2');
  assert.equal(compactImage('song', 'https://evil.example/image/x'), '');
  assert.equal(imageFor({ kind: 'song', img: 'm:640/ab1ab2' }), 'https://mosaic.scdn.co/640/ab1ab2');
});

test('Steam games try the tall art, then the wide one', () => {
  const base = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620';
  const game = { kind: 'game', id: '620', img: '' };
  assert.deepEqual(imagesFor(game), [`${base}/library_600x900.jpg`, `${base}/header.jpg`]);
  assert.deepEqual(imagesFor(game, { large: true }), [`${base}/library_600x900_2x.jpg`, `${base}/header.jpg`]);
  assert.equal(imageFor({ ...game, img: 'u:en/a/a6/Cover.png' }), 'https://upload.wikimedia.org/wikipedia/en/a/a6/Cover.png');
});

test('book image comes from the cover id', () => {
  assert.equal(imageFor({ kind: 'book', img: '8231856' }), 'https://covers.openlibrary.org/b/id/8231856-L.jpg?default=false');
  assert.equal(imageFor({ kind: 'book', img: '' }), '');
});

test('headerTitle uses override, else name and year, else year alone', () => {
  assert.equal(headerTitle({ name: 'Alex', year: 2026, title: '' }), "Alex's Favourites of 2026");
  assert.equal(headerTitle({ name: 'Alex', year: 2026, title: 'My 2026 in things' }), 'My 2026 in things');
  assert.equal(headerTitle({ name: '', year: 2026, title: '' }), 'Favourites of 2026');
});

test('shelvesFor hides empty categories and keeps kind order', () => {
  const s = shelvesFor({ items: [{ kind: 'book', id: '/works/OL1W' }, { kind: 'song', id: 'track:aaaaaaaaaaaa' }] });
  assert.deepEqual(s.map((x) => x.kind), ['song', 'book']);
  assert.equal(s[0].label, 'Songs');
  assert.deepEqual(KINDS, ['song', 'movie', 'show', 'game', 'book']);
});

test('ranked is true only for a real boolean true', () => {
  assert.equal(sanitizeList({ v: 1, ranked: true, items: [] }).ranked, true);
  assert.equal(sanitizeList({ v: 1, ranked: 'yes', items: [] }).ranked, false);
  assert.equal(sanitizeList({ v: 1, items: [] }).ranked, false);
});

test('searched games link to Backloggd and use a Wikipedia image', () => {
  const raw = { kind: 'game', id: 'w:77', title: 'Hollow Knight: Silksong', img: 'u:en/a/a6/Cover.png' };
  const [item] = sanitizeList({ v: 1, items: [raw] }).items;
  assert.equal(item.id, 'w:77');
  assert.equal(linkFor(item), 'https://backloggd.com/search/games/Hollow%20Knight%3A%20Silksong/');
  assert.equal(imageFor(item), 'https://upload.wikimedia.org/wikipedia/en/a/a6/Cover.png');
  assert.equal(compactImage('game', imageFor(item)), item.img);
  assert.equal(imageFor({ ...item, img: '' }), '');
});

test('bad searched game ids and images are dropped', () => {
  assert.deepEqual(sanitizeList({ v: 1, items: [{ kind: 'game', id: 'w:' }, { kind: 'game', id: 'w:1/../x' }, { kind: 'movie', id: 'w:1' }] }).items, []);
  assert.equal(sanitizeList({ v: 1, items: [{ kind: 'game', id: 'w:1', img: 'u:../../x' }] }).items[0].img, '');
});

test('spotlight takes the first item of each category in shelf order', () => {
  const items = [{ kind: 'game', id: '1' }, { kind: 'game', id: '2' }, { kind: 'song', id: 'track:a' }];
  assert.deepEqual(spotlightItems({ items }).map((s) => [s.label, s.singular, s.item.id]), [['Songs', 'Song', 'track:a'], ['Games', 'Game', '1']]);
  assert.deepEqual(spotlightItems({ items: [] }), []);
});

test('title size follows length', () => {
  assert.equal(titleSize('x'.repeat(30)), 'short');
  assert.equal(titleSize('x'.repeat(31)), 'medium');
  assert.equal(titleSize('x'.repeat(60)), 'medium');
  assert.equal(titleSize('x'.repeat(61)), 'long');
});

test('a title cut off in the middle of an emoji still gives a working link', () => {
  const item = sanitizeList({ v: 1, items: [{ kind: 'movie', id: '5', title: 'a'.repeat(119) + '\u{1F600}' }] }).items[0];
  assert.equal(item.title, 'a'.repeat(119));
  assert.ok(linkFor(item).startsWith('https://letterboxd.com/'));
  assert.equal(sanitizeList({ v: 1, name: 'Sam \u{1F600}' }).name, 'Sam \u{1F600}');
});

test('TVmaze posters round trip', () => {
  const url = 'https://static.tvmaze.com/uploads/images/medium_portrait/629/1574642.jpg';
  const show = { kind: 'show', id: '1', img: compactImage('show', url) };
  assert.equal(show.img, 'z:629/1574642');
  assert.deepEqual(imagesFor(show), [url]);
  assert.deepEqual(imagesFor(show, { large: true }), ['https://static.tvmaze.com/uploads/images/original_untouched/629/1574642.jpg', url]);
  assert.equal(sanitizeList({ v: 1, items: [show] }).items[0].img, show.img);
});

test('a pasted https image link works for every kind', () => {
  const key = customImageKey(' https://Example.com/a/b%20c.png?w=300&x=1#top ');
  assert.equal(key, 'h:example.com/a/b%20c.png?w=300&x=1');
  const ids = { song: 'track:aaaaaaaaaaaa', movie: '1', show: '1', game: '620', book: '/works/OL1W' };
  for (const kind of KINDS) {
    const item = sanitizeList({ v: 1, items: [{ kind, id: ids[kind], img: key }] }).items[0];
    assert.equal(imageFor(item), 'https://example.com/a/b%20c.png?w=300&x=1', kind);
  }
});

test('unsafe image links are refused when pasted and when shared', () => {
  const bad = ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'http://example.com/a.png', 'https://127.0.0.1/a.png', 'https://2130706433/a.png',
    'https://[::1]/a.png', 'https://localhost/a.png', 'https://a.localhost/a.png', 'https://a.localhost:8080/a.png', 'https://user:pw@example.com/a.png', 'example.com/a.png', '', `https://example.com/${'a'.repeat(281)}`];
  for (const text of bad) {
    assert.equal(customImageKey(text), '', text);
    const shared = `h:${text.replace('https://', '')}`;
    if (text !== 'example.com/a.png') assert.equal(sanitizeList({ v: 1, items: [{ kind: 'movie', id: '1', img: shared }] }).items[0].img, '', shared);
  }
  assert.notEqual(customImageKey(`https://example.com/${'a'.repeat(280)}`), '');
  for (const img of ['h:example.com/"><script>', 'h:example.com/a b.png', 'h:example.com\\@evil.com/a.png', 'z:../1', 'z:1/2/3']) {
    assert.equal(sanitizeList({ v: 1, items: [{ kind: 'show', id: '1', img }] }).items[0].img, '', img);
  }
});

test('moving an item keeps other categories in place and stops at the ends', () => {
  const list = () => [['show', 'A'], ['song', 'x'], ['show', 'B'], ['show', 'C']].map(([kind, title]) => ({ kind, title }));
  const moved = (index, steps) => { const items = list(); moveWithinKind(items, items[index], steps); return items.map((i) => i.title).join(''); };
  assert.equal(moved(0, 1), 'BxAC');
  assert.equal(moved(0, 2), 'BxCA');
  assert.equal(moved(3, -2), 'CxAB');
  assert.equal(moved(3, 5), 'AxBC');
  assert.equal(moved(1, -1), 'AxBC');
});

test('a still goes before the cover behind an item', () => {
  const steam = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps';
  const cover = 'https://upload.wikimedia.org/wikipedia/en/a/a6/C.png';
  const img = 'u:en/a/a6/C.png';
  assert.deepEqual(backdropsFor({ kind: 'movie', id: '1', img, bg: 'tt15239678' }), ['https://images.metahub.space/background/small/tt15239678/img', cover]);
  assert.deepEqual(backdropsFor({ kind: 'show', id: '1', img, bg: 'z:384/960581' }), ['https://static.tvmaze.com/uploads/images/original_untouched/384/960581.jpg', cover]);
  assert.deepEqual(backdropsFor({ kind: 'game', id: 'w:1', img, bg: 's:620' }), [`${steam}/620/library_hero.jpg`, cover]);
  assert.equal(backdropsFor({ kind: 'game', id: '620', img: '', bg: '' })[0], `${steam}/620/library_hero.jpg`);
  assert.deepEqual(backdropsFor({ kind: 'game', id: 'w:1', img, bg: '' }), [cover]);
});
