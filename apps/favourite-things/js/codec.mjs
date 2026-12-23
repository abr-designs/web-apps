// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// Turns a list into a compact, URL-safe share payload and back.
// Links are "#v<N>=<payload>"; each version N has its own decoder, kept forever.
// Version 1: JSON with short keys, deflate-raw compressed, base64url encoded.
// To change the format, follow docs/share-links.md.

/** The version new links are written in. */
export const LINK_VERSION = 1;

const LIST_KEYS = { v: 'v', name: 'n', year: 'y', title: 't', intro: 'i' };
const ITEM_KEYS = { kind: 'k', id: 'd', title: 'ti', sub: 's', img: 'im', bg: 'bg', note: 'no' };
const KIND_CODES = { song: 's', movie: 'm', show: 't', game: 'g', book: 'b' };
// A hostile link can be short yet expand hugely; stop reading past this.
const MAX_DECODED_BYTES = 256 * 1024;
const MAX_ITEMS = 200;
const CODE_KINDS = Object.fromEntries(Object.entries(KIND_CODES).map(([k, c]) => [c, k]));

export class CodecError extends Error {
  constructor(message = 'Invalid share payload') {
    super(message);
    this.name = 'CodecError';
  }
}

/** The link was made by a newer version of the app than this one. @created Claude (claude-opus-5-6) — 2026-12-22 */
export class NewerVersionError extends CodecError {
  constructor() {
    super('Share link is from a newer version');
    this.name = 'NewerVersionError';
  }
}

/** Copies `source` keys into short wire keys, skipping empty strings. @created Claude (claude-opus-5-5) — 2026-12-21 */
function toWire(source, keyMap) {
  const out = {};
  for (const [full, short] of Object.entries(keyMap)) {
    const value = source[full];
    if (value === undefined || value === '') continue;
    out[short] = value;
  }
  return out;
}

/** Restores full keys from short wire keys, filling missing strings with "". @created Claude (claude-opus-5-5) — 2026-12-21 */
function fromWire(wire, keyMap) {
  const out = {};
  for (const [full, short] of Object.entries(keyMap)) out[full] = short in wire ? wire[short] : '';
  return out;
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
function base64UrlToBytes(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new CodecError();
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
async function pipeBytes(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Inflates bytes, giving up once the output passes MAX_DECODED_BYTES. @created Claude (claude-opus-5-5) — 2026-12-21 */
async function inflateCapped(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_DECODED_BYTES) {
      await reader.cancel();
      throw new CodecError();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** Encodes a list into a share payload in the LINK_VERSION format. @created Claude (claude-opus-5-5) — 2026-12-21 */
export async function encodeList(list) {
  const wire = toWire(list, LIST_KEYS);
  if (list.ranked === true) wire.r = 1;
  wire.it = (list.items || []).map((item) => toWire({ ...item, kind: KIND_CODES[item.kind] }, ITEM_KEYS));
  const json = new TextEncoder().encode(JSON.stringify(wire));
  return bytesToBase64Url(await pipeBytes(json, new CompressionStream('deflate-raw')));
}

/** Builds the URL fragment for a share link. @created Claude (claude-opus-5-6) — 2026-12-22 */
export async function shareHash(list) {
  return `#v${LINK_VERSION}=${await encodeList(list)}`;
}

/** Decodes a version 1 payload. @created Claude (claude-opus-5-5) — 2026-12-21 */
async function decodeV1(payload) {
  let wire;
  try {
    const bytes = await inflateCapped(base64UrlToBytes(payload));
    wire = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new CodecError();
  }
  if (!wire || typeof wire !== 'object' || wire.v !== 1 || !Array.isArray(wire.it)) throw new CodecError();
  const list = fromWire(wire, LIST_KEYS);
  list.year = 'y' in wire ? wire.y : '';
  list.ranked = wire.r === 1;
  list.items = wire.it
    .slice(0, MAX_ITEMS)
    .filter((w) => w && typeof w === 'object')
    .map((w) => ({ ...fromWire(w, ITEM_KEYS), kind: CODE_KINDS[w.k] || '' }));
  return list;
}

// One decoder per released version, each returning the current list shape.
const DECODERS = { 1: decodeV1 };

/** Decodes a share payload into a raw (unsanitised) list; throws NewerVersionError for a version this app doesn't know yet, CodecError on any other bad input. @created Claude (claude-opus-5-6) — 2026-12-22 */
export async function decodeList(payload, version) {
  if (version > LINK_VERSION) throw new NewerVersionError();
  const decode = DECODERS[version];
  if (!decode) throw new CodecError();
  return decode(payload);
}
