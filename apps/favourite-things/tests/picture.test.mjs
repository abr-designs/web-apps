// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fanPlaces, loadPictureCovers, wrapLines } from '../js/picture.mjs';
import { openPictureDialog } from '../js/pictureDialog.mjs';
import { deferred, installFakeDom, settle } from './fakeDom.mjs';

const LINK = 'https://example.com/#v1=abc';
const game = { kind: 'game', id: '620', title: 'Portal 2', sub: '', img: '', bg: '', note: '' };
const list = { v: 1, name: 'Alex', year: 2026, title: '', intro: '', ranked: false, items: [game] };
const covers = [{ item: game, src: '', image: null }];

/** Opens the dialog with a stand-in for drawing, on a device that can or can't share pictures. @created Claude (claude-opus-5-6) — 2026-12-23 */
async function open({ sharing = true, share = async () => {}, draw = async () => new Blob(['x']) } = {}) {
  const { body } = installFakeDom();
  const seen = { copied: [], shared: [] };
  navigator.clipboard.writeText = async (text) => { seen.copied.push(text); };
  if (sharing) {
    navigator.canShare = () => true;
    navigator.share = (data) => { seen.shared.push(data); return share(); };
  }
  openPictureDialog(list, LINK, '', { loadCovers: async () => covers, draw });
  await settle();
  const dialog = body.querySelector('dialog');
  const button = (text) => dialog.querySelectorAll('button').find((b) => b.textContent === text);
  return { dialog, button, seen, status: () => dialog.querySelector('.add-status').textContent };
}

test('the fan starts at the middle and works outwards', () => {
  assert.deepEqual(fanPlaces(1), [0]);
  assert.deepEqual(fanPlaces(2), [-0.5, 0.5]);
  assert.deepEqual(fanPlaces(5), [0, -1, 1, -2, 2]);
});

test('text wraps between words, and splits only a word that is too wide', () => {
  const widthOf = (text) => text.length;
  assert.deepEqual(wrapLines('one two three', 7, widthOf), ['one two', 'three']);
  assert.deepEqual(wrapLines('a abcdefgh b', 5, widthOf), ['a', 'abcde', 'fgh b']);
});

test('a cover uses the first image that can be drawn', async () => {
  const image = {};
  const [cover] = await loadPictureCovers(list, async (url) => (url.endsWith('header.jpg') ? image : null));
  assert.equal(cover.image, image);
  const [missing] = await loadPictureCovers(list, async () => null);
  assert.equal(missing.image, null);
});

test('sharing sends the picture with the link, and copies the link', async () => {
  const { button, seen, status } = await open();
  assert.equal(button('Copy link'), undefined);
  button('Share…').click();
  await settle();
  assert.equal(seen.shared[0].files[0].name, 'favourites-2026.png');
  assert.ok(seen.shared[0].text.endsWith(LINK));
  assert.deepEqual(seen.copied, [LINK]);
  assert.equal(status(), 'Your link is copied too.');
});

test('closing the share menu is not an error, and a failed one says so', async () => {
  const fail = (name) => async () => { throw Object.assign(new Error(), { name }); };
  const cancelled = await open({ share: fail('AbortError') });
  cancelled.button('Share…').click();
  await settle();
  assert.equal(cancelled.status(), '');
  const refused = await open({ share: fail('NotAllowedError') });
  refused.button('Share…').click();
  await settle();
  assert.match(refused.status(), /Couldn't open/);
});

test('without picture sharing the link is copied by itself', async () => {
  const { button, seen } = await open({ sharing: false });
  assert.equal(button('Share…'), undefined);
  button('Copy link').click();
  await settle();
  assert.deepEqual(seen.copied, [LINK]);
});

test('a slow drawing in the old colours does not replace the new one', async () => {
  const light = deferred();
  const { dialog, button } = await open({ draw: (_, __, name) => (name === 'light' ? light.promise : Promise.resolve(new Blob(['dark']))) });
  assert.equal(button('Download').disabled, true);
  dialog.querySelectorAll('input')[1].fire('change');
  await settle();
  const shown = dialog.querySelector('img');
  assert.equal(button('Download').disabled, false);
  light.resolve(new Blob(['light']));
  await settle();
  assert.equal(dialog.querySelector('img'), shown);
});
