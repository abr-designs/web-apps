// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// The Share dialog: copy the full link, or a short one made by is.gd.

import { choicePicker } from './choicePicker.mjs';
import { headerTitle } from './items.mjs';
import { el } from './cards.mjs';
import { onOutsideClick } from './outsideClick.mjs';

const LONG_LINK = 4000;
// is.gd shortened 4,989 characters and refused 7,629 when checked on 2026-12-23.
const SHORT_LINK_MAX = 5000;
const SHORT_LINK_TIMEOUT_MS = 10000;

/** Asks is.gd for a short link, which sends it the whole list. @created Claude (claude-opus-5-6) — 2026-12-23 */
async function shorten(url) {
  const response = await fetch('https://is.gd/create.php', {
    method: 'POST',
    body: new URLSearchParams({ format: 'json', url }),
    signal: AbortSignal.timeout(SHORT_LINK_TIMEOUT_MS),
  });
  const { shorturl } = await response.json();
  if (!/^https:\/\/is\.gd\/\w+$/.test(shorturl)) throw new Error('is.gd made no link');
  return shorturl;
}

/**
 * Copies a link that pastes as its name where formatted text is accepted, and as the address elsewhere.
 * Takes a promise, because Safari allows copying only straight after a click, before a short link is ready.
 * @created Claude (claude-opus-5-6) — 2026-12-23
 */
async function copyLink(link, name) {
  const label = name.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const part = (type, format) => {
    const blob = link.then((url) => new Blob([format(url)], { type }));
    // A browser that refuses the copy never looks at this, and a failed short link is reported by the caller.
    blob.catch(() => {});
    return blob;
  };
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': part('text/html', (url) => `<a href="${url}">${label}</a>`),
      'text/plain': part('text/plain', (url) => url),
    })]);
    return true;
  } catch { /* Try the plain address below. */ }
  try {
    await navigator.clipboard.writeText(await link);
    return true;
  } catch {
    return false;
  }
}

/** Opens the dialog for a list and its share link. `note` is an extra line to show, or "". @created Claude (claude-opus-5-6) — 2026-12-23 */
export function openShareDialog(list, url, note = '') {
  const dialog = el('dialog', 'add-dialog');
  const form = el('div', 'add-form');
  const heading = el('h2', 'add-title', 'Share your list');
  heading.id = 'share-dialog-title';
  dialog.setAttribute('aria-labelledby', heading.id);
  const hint = el('p', 'field-label image-hint');
  const status = el('p', 'add-status');
  status.setAttribute('role', 'status');
  // Shown only when the browser refuses to copy.
  const field = el('label', 'field');
  const address = el('input');
  address.readOnly = true;
  field.append(el('span', 'field-label', 'Link'), address);

  let kind = 'full';
  let shortUrl = '';
  let busy = false;

  const buttons = el('div', 'add-buttons');
  const close = el('button', 'button', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  const copy = el('button', 'button button-primary', 'Copy link');
  copy.type = 'button';
  buttons.append(close, copy);

  const setCopyable = () => { copy.disabled = busy || (kind === 'short' && url.length > SHORT_LINK_MAX); };
  const update = () => {
    const long = url.length > LONG_LINK ? ' This link is long. Some chat apps cut long links, so try it before sending.' : '';
    const text = {
      full: `The link itself holds your whole list.${long}`,
      short: url.length > SHORT_LINK_MAX
        ? 'Your list is too long for a short link. Use the full link instead.'
        : 'Copying a short link sends your list to is.gd, an outside service that stores it so the link can open it.',
    };
    hint.textContent = `${text[kind]} If you change your list later, share it again.${note}`;
    status.textContent = '';
    field.hidden = true;
    setCopyable();
  };

  copy.addEventListener('click', async () => {
    const short = kind === 'short';
    busy = true;
    setCopyable();
    field.hidden = true;
    status.textContent = short && !shortUrl ? 'Making a short link…' : '';
    const link = short ? Promise.resolve(shortUrl || shorten(url)) : Promise.resolve(url);
    const copied = await copyLink(link, headerTitle(list));
    try {
      const ready = await link;
      if (short) shortUrl = ready;
      if (copied) {
        status.textContent = short ? 'Short link copied.' : 'Link copied.';
      } else {
        address.value = ready;
        field.hidden = false;
        address.focus();
        address.select();
        status.textContent = "Couldn't copy it for you. It is selected, so you can copy it yourself.";
      }
    } catch {
      status.textContent = "Couldn't get a short link from is.gd. Try again later, or use the full link.";
    }
    busy = false;
    setCopyable();
  });

  dialog.addEventListener('close', () => dialog.remove());
  onOutsideClick(dialog, () => dialog.close());
  form.append(heading, choicePicker('Link', 'share-link', { full: 'Full link', short: 'Short link' }, (picked) => { kind = picked; update(); }), hint, field, status, buttons);
  dialog.append(form);
  document.body.append(dialog);
  update();
  dialog.showModal();
}
