// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openShareDialog } from '../js/shareDialog.mjs';
import { installFakeDom, settle } from './fakeDom.mjs';

const URL = 'https://example.com/favourite-things/#v1=abc';
const SHORT = 'https://is.gd/abc123';
const listOf = (extra = {}) => ({ v: 1, name: 'Alex', year: 2026, title: '', intro: '', ranked: false, items: [], ...extra });
const answer = (body) => async () => ({ json: async () => body });

/** Opens the dialog. `copy` is "rich", "plain" when named links are refused, or "none". @created Claude (claude-opus-5-6) — 2026-12-23 */
function open({ list = listOf(), url = URL, note = '', copy = 'rich', reply = answer({ shorturl: SHORT }) } = {}) {
  const requests = [];
  const { body } = installFakeDom({ fetchImpl: async (address, options) => { requests.push({ address, options }); return reply(); } });
  const copied = {};
  globalThis.ClipboardItem = class { constructor(parts) { this.parts = parts; } };
  navigator.clipboard.write = async ([item]) => {
    const blobs = await Promise.all(Object.entries(item.parts).map(async ([type, blob]) => [type, await blob]));
    if (copy !== 'rich') throw new TypeError('not supported');
    for (const [type, blob] of blobs) copied[type] = await blob.text();
  };
  navigator.clipboard.writeText = async (text) => {
    if (copy === 'none') throw new Error('refused');
    copied.plainOnly = text;
  };
  openShareDialog(list, url, note);
  const dialog = body.querySelector('dialog');
  const [full, short, address] = dialog.querySelectorAll('input');
  const button = dialog.querySelector('.button-primary');
  return {
    copied, requests, button, address,
    field: dialog.querySelector('.field'),
    hint: () => dialog.querySelector('.image-hint').textContent,
    status: () => dialog.querySelector('.add-status').textContent,
    pickFull: () => full.fire('change'),
    pickShort: () => short.fire('change'),
    press: async () => { button.click(); await settle(); },
  };
}

test('the full link is copied by default, named after the list, without contacting is.gd', async () => {
  const page = open();
  await page.press();
  assert.deepEqual(page.copied, { 'text/html': `<a href="${URL}">Alex's Favourites of 2026</a>`, 'text/plain': URL });
  assert.equal(page.status(), 'Link copied.');
  assert.equal(page.requests.length, 0);
});

test('a list title cannot add HTML to the copied link', async () => {
  const page = open({ list: listOf({ title: 'Me & <b>you</b>' }) });
  await page.press();
  assert.match(page.copied['text/html'], />Me &amp; &lt;b>you&lt;\/b><\/a>$/);
});

test('the plain address is copied when the browser refuses a named link', async () => {
  const page = open({ copy: 'plain' });
  await page.press();
  assert.equal(page.copied.plainOnly, URL);
});

test('a refused copy shows the link to copy by hand', async () => {
  const page = open({ copy: 'none' });
  assert.equal(page.field.hidden, true);
  await page.press();
  assert.equal(page.field.hidden, false);
  assert.equal(page.address.value, URL);
  assert.match(page.status(), /Couldn't copy/);
});

test('choosing a short link says is.gd stores the list, and sends it only on Copy', async () => {
  const page = open();
  page.pickShort();
  await settle();
  assert.match(page.hint(), /sends your list to is\.gd/);
  assert.equal(page.requests.length, 0);
  await page.press();
  const [{ address, options }] = page.requests;
  assert.equal(address, 'https://is.gd/create.php');
  assert.equal(options.method, 'POST');
  assert.equal(options.body.get('url'), URL);
  assert.equal(page.copied['text/plain'], SHORT);
  assert.equal(page.status(), 'Short link copied.');
});

test('copying the short link again reuses it', async () => {
  const page = open();
  page.pickShort();
  await page.press();
  await page.press();
  assert.equal(page.requests.length, 1);
});

test('when is.gd fails, nothing is copied and the full link still works', async () => {
  const replies = [answer({ errorcode: 1, errormessage: 'no' }), answer({ shorturl: 'https://evil.example/' }), async () => { throw new TypeError('offline'); }];
  for (const reply of replies) {
    const page = open({ reply });
    page.pickShort();
    await page.press();
    assert.match(page.status(), /Couldn't get a short link/);
    assert.deepEqual(page.copied, {});
    assert.equal(page.button.disabled, false);
    page.pickFull();
    await page.press();
    assert.equal(page.copied['text/plain'], URL);
  }
});

test('a list too long for is.gd can only be copied as a full link, with a warning', () => {
  const page = open({ url: URL + 'a'.repeat(5000) });
  assert.match(page.hint(), /This link is long/);
  page.pickShort();
  assert.match(page.hint(), /too long for a short link/);
  assert.equal(page.button.disabled, true);
  page.pickFull();
  assert.equal(page.button.disabled, false);
});
