// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeList, decodeList, CodecError } from '../js/codec.mjs';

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
  assert.deepEqual(await decodeList(await encodeList(list)), list);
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
  await assert.rejects(decodeList(s.slice(0, s.length - 8)), CodecError);
});

test('decodeList rejects garbage and empty strings', async () => {
  await assert.rejects(decodeList('!!!'), CodecError);
  await assert.rejects(decodeList(''), CodecError);
});

test('decodeList rejects an unknown version', async () => {
  await assert.rejects(decodeList(await deflateRaw({ v: 99, n: 'x', it: [] })), CodecError);
});

test('ranked flag round trips and is omitted when off', async () => {
  const ranked = { ...sample, ranked: true };
  assert.equal((await decodeList(await encodeList(ranked))).ranked, true);
  const wire = await inflateRaw(await encodeList({ ...sample, ranked: false }));
  assert.equal('r' in wire, false);
  assert.equal((await decodeList(await encodeList(sample))).ranked, false);
});

test('decodeList rejects a payload that expands past the size cap', async () => {
  const bomb = await deflateRaw({ v: 1, n: ' '.repeat(400 * 1024), it: [] });
  assert.ok(bomb.length < 4000, 'the hostile link itself is short');
  await assert.rejects(decodeList(bomb), CodecError);
});

test('decodeList keeps at most 200 items', async () => {
  const it = Array.from({ length: 250 }, (_, i) => ({ k: 'g', d: String(i + 1) }));
  assert.equal((await decodeList(await deflateRaw({ v: 1, it }))).items.length, 200);
});
