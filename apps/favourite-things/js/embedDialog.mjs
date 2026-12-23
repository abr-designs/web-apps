// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// The Embed dialog: a banner as HTML, or a link to the compact view for Notion. Pick colours, see it, and copy it.

import { EMBED_COLOURS, embedHtml, findCovers } from './embed.mjs';
import { widgetUrl } from './widget.mjs';
import { choicePicker } from './choicePicker.mjs';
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

  const banner = buildPreview();
  const widget = el('iframe', 'embed-preview is-widget');
  widget.title = 'Embed preview';
  const label = el('label', 'field');
  const codeName = el('span', 'field-label');
  const code = el('textarea');
  code.readOnly = true;
  code.rows = 4;
  code.spellcheck = false;
  label.append(codeName, code);
  const status = el('p', 'add-status');
  status.setAttribute('role', 'status');
  const hint = el('p', 'field-label image-hint');
  const copy = el('button', 'button button-primary');
  copy.type = 'button';

  let covers = null;
  let target = 'html';
  const picked = { html: 'light', notion: 'light' };

  const showBanner = () => {
    codeName.textContent = 'HTML';
    copy.textContent = 'Copy HTML';
    hint.textContent = `Paste this into a page that accepts HTML. If you change your list later, copy it again.${note}`;
    copy.disabled = !covers;
    status.textContent = covers ? '' : 'Checking covers…';
    code.value = covers ? embedHtml(list, url, covers, picked.html) : '';
    // Stands in for the page around the banner, which "Blend in" takes its colours from.
    const page = getComputedStyle(dialog);
    banner.srcdoc = `<body style="margin:0;font-family:system-ui,sans-serif;background:${page.backgroundColor};color:${page.color}">${code.value}</body>`;
  };
  const showWidget = () => {
    codeName.textContent = 'Link';
    copy.textContent = 'Copy link';
    hint.textContent = `In Notion, type /embed and paste this link, then drag the block's edges to resize it. If you change your list later, paste a new link.${note}`;
    copy.disabled = false;
    status.textContent = '';
    code.value = widgetUrl(url, picked.notion);
    widget.src = code.value;
  };
  const update = () => {
    const html = target === 'html';
    [bannerColours.hidden, banner.hidden] = [!html, !html];
    [widgetColours.hidden, widget.hidden] = [html, html];
    if (html) showBanner();
    else showWidget();
  };
  const pickColours = (name) => {
    picked[target] = name;
    update();
  };

  const targets = choicePicker('For', 'embed-target', { html: 'HTML', notion: 'Notion' }, (name) => {
    target = name;
    update();
  });
  const bannerLabels = Object.fromEntries(Object.entries(EMBED_COLOURS).map(([name, colours]) => [name, colours.label]));
  const bannerColours = choicePicker('Colours', 'embed-colours', bannerLabels, pickColours);
  const widgetColours = choicePicker('Colours', 'widget-colours', { light: 'Light', dark: 'Dark', device: "Match each viewer's device" }, pickColours);

  const buttons = el('div', 'add-buttons');
  const close = el('button', 'button', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => dialog.close());
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.value);
      status.textContent = target === 'html' ? 'HTML copied.' : 'Link copied.';
    } catch {
      code.focus();
      code.select();
      status.textContent = "Couldn't copy it for you. It is selected, so you can copy it yourself.";
    }
  });
  buttons.append(close, copy);

  dialog.addEventListener('close', () => dialog.remove());
  onOutsideClick(dialog, () => dialog.close());
  form.append(heading, targets, bannerColours, widgetColours, banner, widget, label, hint, status, buttons);
  dialog.append(form);
  document.body.append(dialog);
  dialog.showModal();
  update();

  covers = await findCovers(list);
  if (target === 'html') showBanner();
}
