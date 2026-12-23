// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// The Picture dialog: pick colours, see the picture, then share or download it.

import { drawPicture, loadPictureCovers } from './picture.mjs';
import { choicePicker } from './choicePicker.mjs';
import { headerTitle } from './items.mjs';
import { el } from './cards.mjs';
import { onOutsideClick } from './outsideClick.mjs';

/** True when this device's share menu takes pictures. @created Claude (claude-opus-5-6) — 2026-12-23 */
function canSharePictures() {
  return Boolean(navigator.canShare?.({ files: [new File([''], 'picture.png', { type: 'image/png' })] }));
}

/** Opens the dialog for a list and its share link. `note` is an extra line to show, or "". @created Claude (claude-opus-5-6) — 2026-12-23 */
export async function openPictureDialog(list, url, note = '', { loadCovers = loadPictureCovers, draw = drawPicture } = {}) {
  const dialog = el('dialog', 'add-dialog picture-dialog');
  const form = el('div', 'add-form');
  const heading = el('h2', 'add-title', 'Share as a picture');
  heading.id = 'picture-dialog-title';
  dialog.setAttribute('aria-labelledby', heading.id);
  const frame = el('div', 'picture-preview');
  const status = el('p', 'add-status', 'Drawing your picture…');
  status.setAttribute('role', 'status');
  const sharing = canSharePictures();
  const hint = el('p', 'field-label image-hint', `${sharing
    ? 'Share also copies your link, in case the app you pick leaves it out.'
    : "A picture can't hold a link, so send your link along with it."}${note}`);

  let covers = null;
  let colourName = 'light';
  let file = null;
  let shownUrl = '';

  const buttons = el('div', 'add-buttons');
  const addButton = (text, run, primary = false) => {
    const button = el('button', primary ? 'button button-primary' : 'button', text);
    button.type = 'button';
    button.addEventListener('click', run);
    buttons.append(button);
    return button;
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      return false;
    }
  };
  const download = () => {
    const link = el('a');
    link.href = shownUrl;
    link.download = file.name;
    link.click();
  };
  const share = async () => {
    // Not awaited: browsers open the share menu only straight after a click.
    const copying = copyLink();
    try {
      await navigator.share({ files: [file], text: `${headerTitle(list)}\n${url}` });
      status.textContent = (await copying) ? 'Your link is copied too.' : '';
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = "Couldn't open the share menu. Download the picture instead.";
    }
  };

  addButton('Close', () => dialog.close());
  if (!sharing) {
    addButton('Copy link', async () => {
      status.textContent = (await copyLink()) ? 'Link copied.' : "Couldn't copy the link. Close this window and press Share instead.";
    });
  }
  const needPicture = [addButton('Download', download, !sharing)];
  if (sharing) needPicture.push(addButton('Share…', share, true));
  const setReady = (ready) => { for (const button of needPicture) button.disabled = !ready; };
  setReady(false);

  const update = async () => {
    if (!covers) return;
    const wanted = colourName;
    setReady(false);
    let blob = null;
    try {
      blob = await draw(list, covers, wanted);
    } catch { /* Reported below. */ }
    // Closed, or other colours were picked while it was drawn.
    if (!dialog.open || wanted !== colourName) return;
    if (!blob) {
      status.textContent = "Couldn't draw the picture in this browser.";
      return;
    }
    file = new File([blob], `favourites-${list.year}.png`, { type: 'image/png' });
    URL.revokeObjectURL(shownUrl);
    shownUrl = URL.createObjectURL(blob);
    const img = el('img');
    img.alt = `Picture of ${headerTitle(list)}, with covers for ${covers.map(({ item }) => item.title || 'Untitled').join(', ')}`;
    img.src = shownUrl;
    frame.replaceChildren(img);
    status.textContent = '';
    setReady(true);
  };

  dialog.addEventListener('close', () => {
    URL.revokeObjectURL(shownUrl);
    dialog.remove();
  });
  onOutsideClick(dialog, () => dialog.close());
  form.append(heading, choicePicker('Colours', 'picture-colours', { light: 'Light', dark: 'Dark' }, (name) => { colourName = name; update(); }), frame, hint, status, buttons);
  dialog.append(form);
  document.body.append(dialog);
  dialog.showModal();

  covers = await loadCovers(list);
  await update();
}
