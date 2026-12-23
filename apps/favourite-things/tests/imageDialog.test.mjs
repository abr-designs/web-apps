// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openImageDialog } from '../js/imageDialog.mjs';
import { deferred, installFakeDom, settle } from './fakeDom.mjs';

const movie = { kind: 'movie', id: '1', title: 'Dune', sub: '2021', img: '', note: '' };
const LINK = 'https://example.com/a.png';

/** Opens the dialog and records what it resolves to. @created Claude (claude-opus-5-6) — 2026-12-22 */
async function open(options) {
  const { body } = installFakeDom(options);
  const state = { result: 'open' };
  openImageDialog(movie).then((key) => { state.result = key; });
  await settle();
  const dialog = body.querySelector('dialog');
  const [form, input] = [dialog.querySelector('form'), dialog.querySelector('input')];
  const submit = async (text) => { input.enter(text); form.fire('submit'); await settle(); };
  const message = () => dialog.querySelectorAll('.add-status')[1].textContent;
  return { state, dialog, form, input, submit, message };
}

test('a working link is used', async () => {
  const { state, submit } = await open();
  await submit(LINK);
  assert.equal(state.result, 'h:example.com/a.png');
});

test('a link that cannot be used explains why and keeps the dialog open', async () => {
  const { state, submit, message } = await open({ loads: () => false });
  await submit('http://example.com/a.png');
  assert.match(message(), /starts with https/);
  await submit(`https://example.com/${'a'.repeat(300)}`);
  assert.match(message(), /too long/);
  await submit('https://example.com/page');
  assert.match(message(), /didn't open as an image/);
  assert.equal(state.result, 'open');
});

test('a link edited while it is checked is not used', async () => {
  const check = deferred();
  const { state, input, submit } = await open({ loads: () => check.promise });
  await submit(LINK);
  input.enter('https://example.com/b.png');
  check.resolve(true);
  await settle();
  assert.equal(state.result, 'open');
});

test('cancelling while a link is checked changes nothing', async () => {
  const check = deferred();
  const { state, dialog, submit } = await open({ loads: () => check.promise });
  await submit(LINK);
  dialog.fire('cancel');
  check.resolve(true);
  await settle();
  assert.equal(state.result, null);
  assert.equal(dialog.isConnected, false);
});

test('a click outside closes it, and a drag that starts inside does not', async () => {
  const { state, dialog } = await open();
  const [inside, outside] = [{ clientX: 200, clientY: 200 }, { clientX: 10, clientY: 10 }];
  dialog.fire('pointerdown', inside);
  dialog.click(outside);
  await settle();
  assert.equal(state.result, 'open');
  dialog.fire('pointerdown', outside);
  dialog.click(outside);
  await settle();
  assert.equal(state.result, null);
});

test('found images are offered, and picking one uses it', async () => {
  const fetchImpl = async () => ({ ok: true, json: async () => ({ query: { pages: { 1: {
    pageid: 1, index: 1, title: 'Dune (2021 film)', description: '2021 film', thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/en/a/a6/Dune.jpg' },
  } } } }) });
  const { state, dialog } = await open({ fetchImpl });
  dialog.querySelector('.image-choice').click();
  await settle();
  assert.equal(state.result, 'u:en/a/a6/Dune.jpg');
});
