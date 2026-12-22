// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeList, decodeList, shareHash, CodecError, NewerVersionError, LINK_VERSION } from '../js/codec.mjs';
import { modeFor } from '../js/draft.mjs';
import { sanitizeList } from '../js/items.mjs';

const sample = {
  v: 1, name: 'Alex', year: 2026, title: '', intro: '',
  items: [
    { kind: 'song', id: 'track:4uLU6hMCjMI75M1A2tKUQC', title: 'Song', sub: '', img: 'i:abc', note: '' },
    { kind: 'game', id: '620', title: 'Portal 2', sub: '', img: '', note: 'Co-op night' },
  ],
};

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
function fromBase64Url(s) {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
async function inflateRaw(payload) {
  const stream = new Blob([fromBase64Url(payload)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(await new Response(stream).text());
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
async function deflateRaw(obj) {
  const stream = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = Buffer.from(await new Response(stream).arrayBuffer());
  return bytes.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

test('round trips a list with unicode notes', async () => {
  const list = { v: 1, name: 'Zoë', year: 2026, title: '', intro: 'Année 🎉', ranked: false, items: [
    { kind: 'book', id: '/works/OL45804W', title: 'Dune', sub: 'Frank Herbert', img: '8231856', note: 'Spice ✨' }] };
  assert.deepEqual(await decodeList(await encodeList(list), LINK_VERSION), list);
});

test('output is URL safe', async () => {
  assert.match(await encodeList(sample), /^[A-Za-z0-9_-]+$/);
});

test('uses short keys on the wire', async () => {
  const wire = await inflateRaw(await encodeList(sample));
  assert.equal(wire.n, 'Alex');
  assert.equal(wire.y, 2026);
  assert.ok(Array.isArray(wire.it));
  assert.equal(wire.it[0].k, 's');
  assert.equal('items' in wire, false);
  assert.equal('t' in wire, false, 'empty strings are omitted');
});

test('decodeList rejects truncated input', async () => {
  const s = await encodeList(sample);
  await assert.rejects(decodeList(s.slice(0, s.length - 8), LINK_VERSION), CodecError);
});

test('decodeList rejects garbage and empty strings', async () => {
  await assert.rejects(decodeList('!!!', 1), CodecError);
  await assert.rejects(decodeList('', 1), CodecError);
});

test('decodeList rejects an unknown version', async () => {
  await assert.rejects(decodeList(await deflateRaw({ v: 99, n: 'x', it: [] }), 1), CodecError);
});

test('ranked flag round trips and is omitted when off', async () => {
  const ranked = { ...sample, ranked: true };
  assert.equal((await decodeList(await encodeList(ranked), LINK_VERSION)).ranked, true);
  const wire = await inflateRaw(await encodeList({ ...sample, ranked: false }));
  assert.equal('r' in wire, false);
  assert.equal((await decodeList(await encodeList(sample), LINK_VERSION)).ranked, false);
});

test('decodeList rejects a payload that expands past the size cap', async () => {
  const bomb = await deflateRaw({ v: 1, n: ' '.repeat(400 * 1024), it: [] });
  assert.ok(bomb.length < 4000, 'the hostile link itself is short');
  await assert.rejects(decodeList(bomb, 1), CodecError);
});

test('decodeList keeps at most 200 items', async () => {
  const it = Array.from({ length: 250 }, (_, i) => ({ k: 'g', d: String(i + 1) }));
  assert.equal((await decodeList(await deflateRaw({ v: 1, it }), 1)).items.length, 200);
});

// Links made by each released version. Add one per version and never edit or
// regenerate an existing one: they stand in for links people have already shared.
const FROZEN_LINKS = {
  1: 'PY9BToNAGIWvQt56TGEKSGZXMY3GEjVNY6JxATjCSJlphqmNaTiAG09g4lbjMXoTT-ARDDiwfv_3vffv8QzmEUgw3KrDNwhewKhLQwIDhhPeGEc9gkCAYSbl4Ys7vx9vryDQPSkM2N0eFRgaEDyAweg0r5i_XazCMomfkvPjIPFm1FysrmMQmE61VLIAQdNZtRGN6SpqMAiWZjla8q-srdKj04Gci3VtyW7neGrsqR-EY0mpdmNe2Dyk7pBfKW3StUNBIBUYYnWkNo4URWlGLLPYZKd01UwuF34Quf7NoDjdSm7XzHUqK-eM64zr8Z2ITr2oX9Q3LDci587P-yfa-_YP',
};
const FROZEN_LIST = {
  v: 1, name: 'Zoë', year: 2026, title: 'Best of', intro: 'Année 🎉', ranked: true, items: [
    { kind: 'song', id: 'track:4uLU6hMCjMI75M1A2tKUQC', title: 'Song', sub: 'Artist', img: 'i:abc', note: '' },
    { kind: 'movie', id: '123', title: 'Film', sub: '2026', img: '', note: '' },
    { kind: 'show', id: '456', title: 'Show', sub: '', img: '', note: '' },
    { kind: 'game', id: '620', title: 'Portal 2', sub: '', img: '', note: 'Co-op night' },
    { kind: 'book', id: '/works/OL45804W', title: 'Dune', sub: 'Frank Herbert', img: '8231856', note: 'Spice ✨' }] };

test('every released version has a frozen link that still opens', async () => {
  for (let version = 1; version <= LINK_VERSION; version++) {
    const route = modeFor(`#v${version}=${FROZEN_LINKS[version]}`);
    assert.deepEqual(sanitizeList(await decodeList(route.payload, route.version)), FROZEN_LIST, `version ${version}`);
  }
});

// Image and ID formats the first version 1 link does not carry. Frozen too.
const FROZEN_V1_FORMATS = 'Xc1RS8MwFAXg_3JAcBBN23Qtu28ro8OHilPBqYik23SZia023VZG_7uEtUN9Pffc7xywBfkMDSjwgohBWdDzAR8gVGBYgiB1XhsKpdw142S0NV_Xop7F6eZ2et-AwSoQxq4DBmVAUCTzhR8ItOyvVGrZaFVZErEaLWdPqT-ZL5KHq2nxmGTDrMcyte8pQ1Ho8X-c6TiXdS-p0qf5mlafXHKZ85uisqvv1_M3pc3gclO-nwjbEeEw6om7dbHrCesIu65NfoTc7SyIK2dwIbxyf_E7QvvS_gA';

test('version 1 image and ID formats still open', async () => {
  const item = (kind, id, title, img) => ({ kind, id, title, sub: '', img, note: '' });
  const list = sanitizeList(await decodeList(FROZEN_V1_FORMATS, 1));
  assert.deepEqual(list.items, [
    item('song', 'album:4aawyAB9vmqN3uQ7FjRGTy', 'Album', 'i:abc123'),
    item('song', 'playlist:37i9dQZF1DXcBWIGoYBM5M', 'Mix', 'm:640/abc123'),
    item('movie', '123', 'Film', 'u:en/a/ab/Poster_(film).jpg'),
    item('show', '456', 'Show', 't:en/thumb/a/ab/Show%27s.jpg/330px-Show%27s.jpg'),
  ]);
});

test('an original #d= link opens as version 1', async () => {
  const route = modeFor(`#d=${FROZEN_LINKS[1]}`);
  assert.deepEqual(sanitizeList(await decodeList(route.payload, route.version)), FROZEN_LIST);
});

test('shareHash writes the current version and opens again', async () => {
  const hash = await shareHash(FROZEN_LIST);
  assert.ok(hash.startsWith(`#v${LINK_VERSION}=`));
  const route = modeFor(hash);
  assert.deepEqual(await decodeList(route.payload, route.version), FROZEN_LIST);
});

test('decodeList tells a newer version apart from a broken link', async () => {
  await assert.rejects(decodeList(FROZEN_LINKS[1], LINK_VERSION + 1), NewerVersionError);
  await assert.rejects(decodeList(FROZEN_LINKS[1], 0), (e) => e instanceof CodecError && !(e instanceof NewerVersionError));
});

test('a searched game survives a share link', async () => {
  const game = { kind: 'game', id: 'w:77', title: 'Silksong', sub: '2025', img: 'u:en/a/a6/Cover.png', note: 'Hard' };
  const decoded = sanitizeList(await decodeList(await encodeList({ ...sample, items: [game] }), LINK_VERSION));
  assert.deepEqual(decoded.items, [game]);
});

test('TVmaze and pasted image keys survive a share link', async () => {
  const items = [
    { kind: 'show', id: '456', title: 'Show', sub: '', img: 'z:629/1574642', note: '' },
    { kind: 'song', id: 'track:4uLU6hMCjMI75M1A2tKUQC', title: 'Song', sub: '', img: 'h:example.com/a.png?w=1', note: '' },
  ];
  const decoded = sanitizeList(await decodeList(await encodeList({ ...sample, items }), LINK_VERSION));
  assert.deepEqual(decoded.items, items);
});
