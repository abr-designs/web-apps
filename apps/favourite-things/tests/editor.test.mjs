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
  renderEditor(root, document.createElement('div'));
  const labelled = (text) => root.querySelectorAll('button').find((b) => (b.getAttribute('aria-label') ?? '').startsWith(text));
  return { ...dom, root, labelled };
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
