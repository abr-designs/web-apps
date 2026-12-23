// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { embedHtml, findCovers } from '../js/embed.mjs';
import { openEmbedDialog } from '../js/embedDialog.mjs';
import { deferred, installFakeDom, settle } from './fakeDom.mjs';

const URL = 'https://example.com/favourite-things/#v1=abc';
const item = (kind, id, title, img = '') => ({ kind, id, title, sub: '', img, bg: '', note: '' });
const song = item('song', 'track:aaaaaaaaaaaa', 'Tune', 'i:abc');
const show = item('show', '1', 'Severance', 'z:2/2');
const game = item('game', '620', 'Portal 2');
const listOf = (...items) => ({ v: 1, name: 'Alex', year: 2026, title: '', intro: '', ranked: false, items });

test('covers are the first item of each category, in shelf order', async () => {
  const covers = await findCovers(listOf(game, song, { ...song, title: 'Second' }), async () => true);
  assert.deepEqual(covers.map((c) => c.item.title), ['Tune', 'Portal 2']);
});

test('a cover uses the first image that loads, and none when all fail', async () => {
  const [cover] = await findCovers(listOf(game), async (url) => url.endsWith('header.jpg'));
  assert.match(cover.src, /620\/header\.jpg$/);
  const [missing] = await findCovers(listOf(game), async () => false);
  assert.equal(missing.src, '');
  const html = embedHtml(listOf(game), URL, [missing], 'light');
  assert.doesNotMatch(html, /<img/);
  assert.match(html, />Portal 2<\/span>/);
});

test('text from the list cannot add markup', () => {
  const nasty = '"><script>alert(1)</script>\'&';
  const list = { ...listOf({ ...song, title: nasty }), title: nasty, intro: nasty };
  for (const src of ['', 'https://example.com/a.jpg?b=1&c=2']) {
    const html = embedHtml(list, URL, [{ item: list.items[0], src }], 'light');
    assert.doesNotMatch(html, /<script/);
    assert.match(html, /&quot;&gt;&lt;script&gt;/);
  }
});

test('the banner links to the list, on one line, without scripts, frames or classes', () => {
  const html = embedHtml(listOf(song), URL, [{ item: song, src: 'https://i.scdn.co/image/abc' }], 'dark');
  assert.equal(html.split(`href="${URL}"`).length - 1, 2);
  assert.match(html, /Alex&#39;s Favourites of 2026/);
  assert.doesNotMatch(html, /\n|<script|<iframe|<style|class=/);
});

test('TVmaze is credited only when one of its images is used', () => {
  const list = listOf(show);
  assert.match(embedHtml(list, URL, [{ item: show, src: 'https://static.tvmaze.com/uploads/images/medium_portrait/2/2.jpg' }], 'light'), /tvmaze\.com\/"/);
  assert.doesNotMatch(embedHtml(list, URL, [{ item: show, src: '' }], 'light'), /tvmaze/);
});

test('the dialog copies the HTML in the chosen colours', async () => {
  const { body } = installFakeDom();
  let copied = '';
  navigator.clipboard.writeText = async (text) => { copied = text; };
  await openEmbedDialog(listOf(song), URL);
  const dialog = body.querySelector('dialog');
  const copy = dialog.querySelector('.button-primary');
  copy.click();
  await settle();
  assert.match(copied, /background:#FFFFFF/);
  dialog.querySelectorAll('input')[3].fire('change');
  copy.click();
  await settle();
  assert.match(copied, /background:#1A261F/);
  assert.ok(dialog.querySelector('iframe').srcdoc.includes(copied));
});

test('copying waits for the covers, and a refused copy says so', async () => {
  const check = deferred();
  const { body } = installFakeDom({ loads: () => check.promise });
  navigator.clipboard.writeText = async () => { throw new Error('refused'); };
  openEmbedDialog(listOf(song), URL);
  const copy = body.querySelector('dialog').querySelector('.button-primary');
  assert.equal(copy.disabled, true);
  check.resolve(true);
  await settle();
  assert.equal(copy.disabled, false);
  copy.click();
  await settle();
  assert.match(body.querySelector('.add-status').textContent, /Couldn't copy/);
});

test('a title tile that blends in takes the page text colour, not its link colour', () => {
  const html = embedHtml(listOf(game), URL, [{ item: game, src: '' }], 'blend');
  assert.match(html, /<a [^>]*color:inherit;text-decoration:none"><span/);
});

test('choosing Notion copies a link to the compact view, without waiting for covers', async () => {
  const { body } = installFakeDom({ loads: () => new Promise(() => {}) });
  let copied = '';
  navigator.clipboard.writeText = async (text) => { copied = text; };
  openEmbedDialog(listOf(song), URL);
  const dialog = body.querySelector('dialog');
  const radios = dialog.querySelectorAll('input');
  radios[1].fire('change');
  radios.at(-1).fire('change');
  dialog.querySelector('.button-primary').click();
  await settle();
  assert.equal(copied, 'https://example.com/favourite-things/?embed=device#v1=abc');
  assert.equal(dialog.querySelectorAll('iframe')[1].src, copied);
});
