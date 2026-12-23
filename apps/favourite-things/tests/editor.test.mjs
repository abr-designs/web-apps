// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { renderEditor } from '../js/editor.mjs';
import { deferred, installFakeDom, settle } from './fakeDom.mjs';

const WIKI_IMG = 'u:en/a/a6/Card.jpg';
const wikiShow = { query: { pages: { 1: {
  pageid: 1, index: 1, title: 'Severance (TV series)', description: 'American TV series', thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/en/a/a6/Card.jpg' },
} } } };
const tvmazeShow = [{ show: { name: 'Severance', premiered: '2022-02-18', image: { medium: 'https://static.tvmaze.com/uploads/images/medium_portrait/2/2.jpg' } } }];

/** Renders the editor with a draft. @created Claude (claude-opus-5-6) — 2026-12-22 */
function start(options = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  const dom = installFakeDom(options);
  const root = document.createElement('main');
  document.body.append(root);
  const actions = document.createElement('div');
  renderEditor(root, actions);
  const labelled = (text) => [...root.querySelectorAll('button'), ...root.querySelectorAll('.drag-grip')].find((b) => (b.getAttribute('aria-label') ?? '').startsWith(text));
  return { ...dom, root, actions, labelled };
}

/** Adds Severance through the add dialog, with its first TVmaze answer held back. @created Claude (claude-opus-5-6) — 2026-12-22 */
async function addShow() {
  const answer = deferred();
  const tvmaze = [answer.promise];
  const fetchImpl = async (url) => ({ ok: true, json: async () => (new URL(url).host === 'api.tvmaze.com' ? tvmaze.shift() ?? [] : wikiShow) });
  const page = start({ fetchImpl });
  page.root.querySelectorAll('.add-tile').find((b) => b.textContent.includes('show')).click();
  page.body.querySelector('dialog').querySelector('input').enter('Severance');
  mock.timers.tick(300);
  await settle();
  page.body.querySelector('.result').click();
  await settle();
  assert.equal(page.saved().items[0].img, WIKI_IMG);
  return { ...page, finishLookup: async () => { answer.resolve(tvmazeShow); await settle(); } };
}

const song = { kind: 'song', id: 'track:aaaaaaaaaaaa', title: 'Old', sub: '', img: '', note: '' };
const draft = (...items) => ({ v: 1, name: '', year: 2026, title: '', intro: '', ranked: true, items });

test('a late lookup changes only the artwork of its card', async () => {
  const { root, saved, finishLookup } = await addShow();
  const [card, note] = [root.querySelector('.card-edit'), root.querySelector('textarea')];
  note.enter('Half a no');
  await finishLookup();
  assert.equal(saved().items[0].img, 'z:2/2');
  assert.equal(root.querySelector('.card-edit'), card);
  assert.equal(root.querySelector('textarea'), note);
  assert.equal(saved().items[0].note, 'Half a no');
});

test('an item removed during its lookup stays removed, and undo brings it back with its image', async () => {
  const { labelled, toast, saved, finishLookup } = await addShow();
  labelled('Remove').click();
  await finishLookup();
  assert.deepEqual(saved().items, []);
  toast.querySelector('button').click();
  assert.equal(saved().items[0].img, 'z:2/2');
});

test('undo during the lookup still gets the image', async () => {
  const { labelled, toast, saved, finishLookup } = await addShow();
  labelled('Remove').click();
  toast.querySelector('button').click();
  await finishLookup();
  assert.equal(saved().items[0].img, 'z:2/2');
});

test('a hand-picked image is kept, even when it is the one already shown', async () => {
  const { body, root, saved, finishLookup } = await addShow();
  root.querySelector('.change-image').click();
  await settle();
  body.querySelector('.image-choice').click();
  await settle();
  await finishLookup();
  assert.equal(saved().items[0].img, WIKI_IMG);
});

test('editing a title updates its title cover and button labels, and keeps the rank', () => {
  const { root, labelled } = start({ draft: draft(song) });
  const title = root.querySelector('.card-edit').querySelector('input');
  title.enter('New name');
  assert.equal(root.querySelector('.title-cover').textContent, 'New name');
  assert.ok(root.querySelector('.rank'));
  assert.ok(labelled('Change image for New name'));
  assert.ok(labelled('Remove New name'));
  title.enter('');
  assert.equal(root.querySelector('.title-cover').textContent, 'Untitled');
  assert.ok(labelled('Change image for song'));
});

test('the Share message shows by its button, and other messages at the bottom', async () => {
  const { actions, toast, labelled } = start({ draft: draft(song) });
  actions.querySelector('.button-primary').click();
  for (let i = 0; i < 50 && !toast.textContent; i += 1) await settle();
  assert.match(toast.textContent, /Link copied/);
  assert.ok(toast.classList.contains('is-beside'));
  labelled('Remove').click();
  assert.equal(toast.classList.contains('is-beside'), false);
});

const shows = ['A', 'B', 'C'].map((title, i) => ({ kind: 'show', id: String(i + 1), title, sub: '', img: '', note: '' }));

/** Drags the first card sideways with a pointer, starting on one part of it. @created Claude (claude-opus-5-6) — 2026-12-22 */
function drag(page, { from = '.drag-grip', by, pointerType = 'touch', end = 'pointerup' }) {
  const target = page.root.querySelector('.card-edit').querySelector(from);
  const pointer = (clientX) => ({ pointerId: 1, button: 0, pointerType, clientX });
  target.fire('pointerdown', pointer(500));
  target.fire('pointermove', pointer(500 + by));
  if (end === 'Escape') document.fire('keydown', { key: 'Escape' });
  target.fire(end === 'Escape' ? 'pointerup' : end, pointer(500 + by));
}
const order = (page) => page.saved().items.map((i) => i.title).join('');

test('dragging a card moves it to where it is dropped, within its category', () => {
  const page = start({ draft: draft(shows[0], song, shows[1], shows[2]) });
  page.root.querySelectorAll('.card-edit')[0].remove();
  drag(page, { by: 480 });
  assert.equal(order(page), 'BOldCA');
});

test('a mouse can drag by the artwork, and touch there still scrolls', () => {
  const page = start({ draft: draft(...shows) });
  page.root.querySelector('.card-edit').querySelector('input').enter('A');
  drag(page, { by: 240, from: '.art' });
  assert.equal(order(page), 'ABC');
  drag(page, { by: 240, from: '.art', pointerType: 'mouse' });
  assert.equal(order(page), 'BAC');
});

test('a small, cancelled or escaped drag changes nothing', () => {
  const page = start({ draft: draft(...shows) });
  page.root.querySelector('.card-edit').querySelector('input').enter('A');
  drag(page, { by: 4 });
  drag(page, { by: 100 });
  drag(page, { by: 480, end: 'pointercancel' });
  drag(page, { by: 480, end: 'Escape' });
  assert.equal(order(page), 'ABC');
  assert.ok(!page.root.querySelector('.card-edit').style.transform);
});

test('only a card with others beside it can be dragged', () => {
  const { root } = start({ draft: draft(song) });
  assert.equal(root.querySelector('.drag-grip'), null);
});

test('rows keep their scroll position when cards are redrawn', () => {
  const { root, labelled } = start({ draft: draft(...shows) });
  root.querySelectorAll('.shelf-row')[2].scrollLeft = 300;
  labelled('Remove A').click();
  assert.equal(root.querySelectorAll('.shelf-row')[2].scrollLeft, 300);
});

test('the arrow keys on the drag icon move a card and keep the focus on it', () => {
  const page = start({ draft: draft(...shows) });
  const { root, labelled } = page;
  assert.equal(labelled('Move'), undefined);
  labelled('Reorder A, 1 of 3').fire('keydown', { key: 'ArrowRight' });
  assert.equal(order(page), 'BAC');
  assert.equal(document.activeElement, labelled('Reorder A, 2 of 3'));
  labelled('Reorder A, 2 of 3').fire('keydown', { key: 'ArrowLeft' });
  assert.equal(order(page), 'ABC');
  labelled('Reorder A, 1 of 3').fire('keydown', { key: 'ArrowLeft' });
  assert.equal(order(page), 'ABC');
  root.querySelector('.card-edit').querySelector('input').enter('Z');
  assert.ok(labelled('Reorder Z, 1 of 3'));
});

test('a tooltip beside the ranked toggle says it adds The best of the best', () => {
  const row = start().root.querySelector('.toggle-row');
  const tip = row.querySelector('.tooltip');
  assert.match(tip.textContent, /The best of the best/);
  assert.equal(row.querySelector('.help-button').getAttribute('aria-describedby'), tip.id);
});

test('Share says when stills are still loading, and stops once they are found', async () => {
  const answer = deferred();
  const page = { query: { pages: { 501: { pageid: 501, pageprops: { wikibase_item: 'Q501' } } } } };
  const claims = { claims: { P345: [{ mainsnak: { datavalue: { value: 'tt0000501' } } }] } };
  const fetchImpl = async (url) => ({ ok: true, json: async () => (url.includes('wikidata.org') ? answer.promise : page) });
  const movie = { kind: 'movie', id: '501', title: 'Heat', sub: '1995', img: '', note: '' };
  const { actions, toast, saved } = start({ fetchImpl, draft: draft(movie) });
  const share = actions.querySelectorAll('button').find((b) => b.textContent === 'Share');
  await settle();
  share.click();
  for (let i = 0; i < 50 && !toast.textContent; i += 1) await settle();
  assert.match(toast.textContent, /^Link copied\. Some backgrounds are still loading/);
  answer.resolve(claims);
  await settle();
  assert.equal(saved().items[0].bg, 'tt0000501');
  toast.textContent = '';
  share.click();
  // Packing the link runs outside the event loop, so it can outlast one settle().
  for (let i = 0; i < 50 && !toast.textContent; i += 1) await settle();
  assert.equal(toast.textContent, 'Link copied.');
});

/** Shares a draft and returns what reached the clipboard. @created Claude (claude-opus-5-6) — 2026-12-23 */
async function shareWith(list, { richCopy = true } = {}) {
  const page = start({ draft: list });
  const copied = {};
  globalThis.ClipboardItem = class { constructor(parts) { this.parts = parts; } };
  navigator.clipboard.writeText = async (text) => { copied.plainOnly = text; };
  navigator.clipboard.write = async ([item]) => {
    if (!richCopy) throw new TypeError('not supported');
    for (const [type, blob] of Object.entries(item.parts)) copied[type] = await blob.text();
  };
  page.actions.querySelector('.button-primary').click();
  for (let i = 0; i < 50 && !page.toast.textContent; i += 1) await settle();
  delete globalThis.ClipboardItem;
  assert.match(page.toast.textContent, /^Link copied/);
  return copied;
}

test('Share copies a link named after the list, with the plain address beside it', async () => {
  const copied = await shareWith({ ...draft(song), name: 'Alex' });
  const url = copied['text/plain'];
  assert.match(url, /^https:\/\/example\.com\/#v1=[\w-]+$/);
  assert.equal(copied['text/html'], `<a href="${url}">Alex's Favourites of 2026</a>`);
  assert.equal(copied.plainOnly, undefined);
});

test('a list title cannot add HTML to the copied link', async () => {
  const copied = await shareWith({ ...draft(song), title: 'Me & <b>you</b>' });
  assert.match(copied['text/html'], />Me &amp; &lt;b>you&lt;\/b><\/a>$/);
});

test('Share copies the plain address when the browser refuses a named link', async () => {
  const copied = await shareWith(draft(song), { richCopy: false });
  assert.match(copied.plainOnly, /^https:\/\/example\.com\/#v1=/);
});

/** Opens the first card's edit window on a phone. @created Claude (claude-opus-5-6) — 2026-12-23 */
function editOnPhone(options = {}) {
  const page = start({ phone: true, draft: draft(...shows), ...options });
  page.root.querySelector('.edit-button').click();
  const dialog = page.body.querySelector('.edit-dialog');
  const button = (text) => dialog.querySelectorAll('button').find((b) => b.textContent === text);
  return { ...page, dialog, button };
}

test('phones get short cards without fields, and other screens keep theirs', () => {
  const phone = start({ phone: true, draft: draft(...shows) });
  assert.equal(phone.root.querySelectorAll('.card-compact').length, 3);
  assert.equal(phone.root.querySelector('textarea'), null);
  const wide = start({ draft: draft(...shows) });
  assert.equal(wide.root.querySelector('.edit-button'), null);
  assert.equal(wide.root.querySelectorAll('textarea').length, 3);
});

test('the edit window saves while typing, and closing it updates the card and returns the focus', () => {
  const page = editOnPhone();
  page.dialog.querySelector('input').enter('New name');
  page.dialog.querySelector('textarea').enter('Loved it');
  assert.equal(page.saved().items[0].title, 'New name');
  assert.equal(page.saved().items[0].note, 'Loved it');
  assert.equal(page.dialog.querySelector('.title-cover').textContent, 'New name');
  page.button('Done').click();
  assert.equal(page.body.querySelector('.edit-dialog'), null);
  assert.equal(page.root.querySelector('.card-title').textContent, 'New name');
  assert.equal(document.activeElement, page.labelled('Edit New name'));
});

test('Remove in the edit window closes it, and Undo brings the item back', () => {
  const page = editOnPhone();
  page.button('Remove').click();
  assert.equal(page.body.querySelector('.edit-dialog'), null);
  assert.equal(order(page), 'BC');
  page.toast.querySelector('button').click();
  assert.equal(order(page), 'ABC');
});

test('a new image shows in the edit window and on the card', async () => {
  const page = editOnPhone({ draft: draft({ ...shows[0], img: 'z:1/1' }) });
  page.button('Change image').click();
  await settle();
  const picker = page.body.querySelector('.add-dialog');
  picker.querySelector('input').enter('https://example.com/new.jpg');
  picker.querySelector('form').fire('submit');
  await settle();
  assert.equal(page.saved().items[0].img, 'h:example.com/new.jpg');
  assert.match(page.dialog.querySelector('img').src, /new\.jpg/);
  assert.match(page.root.querySelector('.card-compact').querySelector('img').src, /new\.jpg/);
});

test('phone cards are dragged up and down, or moved with the up and down arrow keys', () => {
  const page = start({ phone: true, draft: draft(...shows) });
  const grip = page.root.querySelector('.drag-grip');
  const pointer = (clientY) => ({ pointerId: 1, button: 0, pointerType: 'touch', clientX: 0, clientY });
  grip.fire('pointerdown', pointer(100));
  grip.fire('pointermove', pointer(580));
  grip.fire('pointerup', pointer(580));
  assert.equal(order(page), 'BCA');
  page.labelled('Reorder A, 3 of 3').fire('keydown', { key: 'ArrowUp' });
  assert.equal(order(page), 'BAC');
  assert.equal(document.activeElement, page.labelled('Reorder A, 2 of 3'));
});

test('the note field asks the browser to check spelling', () => {
  const { root } = start({ draft: draft(song) });
  assert.equal(root.querySelector('textarea').spellcheck, true);
});
