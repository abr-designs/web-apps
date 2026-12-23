// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// The full-screen window for editing one item on a phone. The editor supplies the artwork and fields,
// which save as they change, so every way out of the window only closes it.

import { el } from './cards.mjs';

/** Opens the window; `onClose` runs however it is closed. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function openEditDialog({ heading, art, fields, onRemove, onClose }) {
  const dialog = el('dialog', 'edit-dialog');
  const title = el('h2', 'add-title', heading);
  title.id = 'edit-dialog-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const close = el('button', 'icon-button', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  const head = el('div', 'edit-head');
  head.append(title, close);
  const remove = el('button', 'button edit-remove', 'Remove');
  remove.type = 'button';
  const done = el('button', 'button button-primary', 'Done');
  done.type = 'button';
  const foot = el('div', 'edit-foot');
  foot.append(remove, done);

  close.addEventListener('click', () => dialog.close());
  done.addEventListener('click', () => dialog.close());
  remove.addEventListener('click', () => {
    dialog.close();
    onRemove();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    onClose();
  });

  dialog.append(head, art, ...fields, foot);
  document.body.append(dialog);
  dialog.showModal();
}
