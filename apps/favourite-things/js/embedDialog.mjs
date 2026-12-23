// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// The Embed dialog: pick colours, see the banner, and copy its HTML.

import { EMBED_COLOURS, embedHtml, findCovers } from './embed.mjs';
import { el } from './cards.mjs';
import { onOutsideClick } from './outsideClick.mjs';

/** Builds the preview: a frame that runs no scripts and keeps this app's styles away from the banner. @created Claude (claude-opus-5-6) — 2026-12-23 */
function buildPreview() {
  const frame = el('iframe', 'embed-preview');
  frame.title = 'Embed preview';
  // Same origin only so its height can be read.
  frame.setAttribute('sandbox', 'allow-same-origin allow-popups');
  frame.addEventListener('load', () => {
    const fit = () => { frame.style.height = `${Math.ceil(frame.contentDocument.body.getBoundingClientRect().height)}px`; };
    fit();
    frame.contentWindow.addEventListener('resize', fit);
  });
  return frame;
}

/** Opens the dialog for a list and its share link. `note` is an extra line to show, or "". @created Claude (claude-opus-5-6) — 2026-12-23 */
export async function openEmbedDialog(list, url, note = '') {
  const dialog = el('dialog', 'add-dialog embed-dialog');
  const form = el('div', 'add-form');
  const heading = el('h2', 'add-title', 'Embed your list');
  heading.id = 'embed-dialog-title';
  dialog.setAttribute('aria-labelledby', heading.id);

  const preview = buildPreview();
  const label = el('label', 'field');
  const code = el('textarea');
  code.readOnly = true;
  code.rows = 4;
  code.spellcheck = false;
  label.append(el('span', 'field-label', 'HTML'), code);
  const status = el('p', 'add-status', 'Checking covers…');
  status.setAttribute('role', 'status');
  const hint = el('p', 'field-label image-hint', `Paste this into a page that accepts HTML. If you change your list later, copy it again.${note}`);

  let covers = null;
  let colourName = 'light';
  const update = () => {
    if (!covers) return;
    const html = embedHtml(list, url, covers, colourName);
    code.value = html;
    // Stands in for the page around the banner, which "Blend in" takes its colours from.
    const page = getComputedStyle(dialog);
    preview.srcdoc = `<body style="margin:0;font-family:system-ui,sans-serif;background:${page.backgroundColor};color:${page.color}">${html}</body>`;
  };

  const colours = el('fieldset', 'embed-colours');
  colours.append(el('legend', 'field-label', 'Colours'), ...Object.entries(EMBED_COLOURS).map(([name, { label: text }]) => {
    const option = el('label', 'toggle');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'embed-colours';
    radio.checked = name === colourName;
    radio.addEventListener('change', () => {
      colourName = name;
      status.textContent = '';
      update();
    });
    option.append(radio, el('span', '', text));
    return option;
  }));

  const buttons = el('div', 'add-buttons');
  const close = el('button', 'button', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  const copy = el('button', 'button button-primary', 'Copy HTML');
  copy.type = 'button';
  copy.disabled = true;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.value);
      status.textContent = 'HTML copied.';
    } catch {
      code.focus();
      code.select();
      status.textContent = "Couldn't copy it for you. The HTML is selected, so you can copy it yourself.";
    }
  });
  buttons.append(close, copy);

  dialog.addEventListener('close', () => dialog.remove());
  onOutsideClick(dialog, () => dialog.close());
  form.append(heading, colours, preview, label, hint, status, buttons);
  dialog.append(form);
  document.body.append(dialog);
  dialog.showModal();

  covers = await findCovers(list);
  status.textContent = '';
  copy.disabled = false;
  update();
}
