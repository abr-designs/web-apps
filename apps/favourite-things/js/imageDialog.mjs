// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// The Change image dialog: pick one of the images found for an item, or paste an image link.

import { findImages, hasWorkingImage } from './artwork.mjs';
import { customImageKey } from './items.mjs';
import { el, renderArt } from './cards.mjs';
import { onOutsideClick } from './outsideClick.mjs';

/** Opens the dialog for an item; resolves the chosen image key, or null when cancelled. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function openImageDialog(item) {
  return new Promise((resolve) => {
    const dialog = el('dialog', 'add-dialog');
    const form = el('form', 'add-form');
    const status = el('p', 'add-status', 'Looking for images…');
    status.setAttribute('role', 'status');
    const found = el('div', 'image-choices');
    const label = el('label', 'field');
    const input = el('input');
    input.type = 'text';
    input.inputMode = 'url';
    input.autocomplete = 'off';
    input.placeholder = 'https://example.com/cover.jpg';
    label.append(el('span', 'field-label', 'Image link'), input);
    const hint = el('p', 'field-label image-hint', 'The image stays on that site, so it can disappear if they remove it.');
    const linkStatus = el('p', 'add-status');
    linkStatus.setAttribute('role', 'status');
    const buttons = el('div', 'add-buttons');
    const cancel = el('button', 'button', 'Cancel');
    cancel.type = 'button';
    const use = el('button', 'button button-primary', 'Use link');
    use.type = 'submit';
    buttons.append(cancel, use);

    const finish = (key) => {
      dialog.close();
      dialog.remove();
      resolve(key);
    };
    const showLinkError = (text) => {
      linkStatus.textContent = text;
      linkStatus.classList.add('is-error');
    };
    const clearLinkStatus = () => {
      linkStatus.textContent = '';
      linkStatus.classList.remove('is-error');
    };

    const offerFound = async () => {
      const keys = await findImages(item);
      const working = await Promise.all(keys.map((img) => hasWorkingImage({ ...item, img })));
      const choices = keys.filter((_, i) => working[i]);
      found.replaceChildren(...choices.map((img, i) => {
        const choice = el('button', 'image-choice');
        choice.type = 'button';
        choice.setAttribute('aria-label', `Use image ${i + 1}`);
        choice.setAttribute('aria-pressed', String(img === item.img));
        choice.append(renderArt({ ...item, img }));
        choice.addEventListener('click', () => finish(img));
        return choice;
      }));
      const others = choices.some((img) => img !== item.img);
      status.textContent = others ? '' : 'No other images found. You can paste a link instead.';
    };

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearLinkStatus();
      const img = customImageKey(input.value);
      if (!img) {
        showLinkError(/^\s*https:/i.test(input.value)
          ? "That link is too long or can't be used here. Try a shorter link to the image."
          : 'Paste a link that starts with https://');
        return;
      }
      linkStatus.textContent = 'Checking the image…';
      use.disabled = true;
      const works = await hasWorkingImage({ ...item, img });
      use.disabled = false;
      // Closed, or the link was edited while it was being checked.
      if (!dialog.open || customImageKey(input.value) !== img) return;
      if (works) finish(img);
      else showLinkError("That link didn't open as an image. Try right-clicking the picture and copying its image address.");
    });
    input.addEventListener('input', clearLinkStatus);
    cancel.addEventListener('click', () => finish(null));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(null);
    });
    onOutsideClick(dialog, () => finish(null));

    form.append(el('h2', 'add-title', 'Change image'), status, found, label, hint, linkStatus, buttons);
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();
    offerFound();
  });
}
