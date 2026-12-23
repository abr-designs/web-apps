// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// The editor: header fields, a shelf per category with editable cards, autosave,
// and the Share and Preview actions.

import { shareHash } from './codec.mjs';
import { KINDS, KIND_LABELS, headerTitle, moveWithinKind } from './items.mjs';
import { loadDraft, saveDraft } from './draft.mjs';
import { el, renderArt, renderRank, renderCredit, titleCover } from './cards.mjs';
import { openAddDialog } from './addDialog.mjs';
import { openImageDialog } from './imageDialog.mjs';
import { fillImage, findStills } from './artwork.mjs';
import { enableDrag } from './dragCards.mjs';

const LONG_LINK = 4000;
const UNDO_MS = 5000;
const STILLS_PENDING = ' Some backgrounds are still loading. Share again in a moment to include them.';
const SUB_PLACEHOLDER = { song: 'Artist (optional)', movie: 'Year', show: 'Year', game: 'Year (optional)', book: 'Author' };
const SINGULAR = { song: 'song', movie: 'movie', show: 'show', game: 'game', book: 'book' };

let toastTimer = 0;

/** Shows a message under the `beside` button, or at the bottom of the page without one, with an optional action button. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function showToast(text, { action = null, duration = 3000, beside = null } = {}) {
  const toast = document.getElementById('toast');
  toast.classList.remove('is-beside');
  if (beside) {
    const box = beside.getBoundingClientRect();
    toast.style.setProperty('--toast-top', `${box.bottom + 8}px`);
    toast.style.setProperty('--toast-right', `${document.documentElement.clientWidth - box.right}px`);
    toast.classList.add('is-beside');
  }
  toast.replaceChildren(document.createTextNode(text));
  if (action) {
    const button = el('button', '', action.label);
    button.type = 'button';
    button.addEventListener('click', () => {
      action.run();
      toast.classList.remove('is-visible');
    });
    toast.append(button);
  }
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), duration);
}

/** Builds a labelled text field bound to a getter and setter. @created Claude (claude-opus-5-5) — 2026-12-21 */
function textField(labelText, { value, max, placeholder = '', multiline = false, onInput }) {
  const label = el('label', 'field');
  const input = el(multiline ? 'textarea' : 'input');
  input.value = value;
  input.maxLength = max;
  input.placeholder = placeholder;
  if (multiline) input.rows = 3;
  input.addEventListener('input', () => onInput(input.value));
  label.append(el('span', 'field-label', labelText), input);
  return { label, input };
}

/** Copies a link that pastes as its name where formatted text is accepted, and as the address elsewhere. @created Claude (claude-opus-5-6) — 2026-12-23 */
async function copyLink(url, name) {
  const label = name.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([`<a href="${url}">${label}</a>`], { type: 'text/html' }),
      'text/plain': new Blob([url], { type: 'text/plain' }),
    })]);
    return true;
  } catch {
    return copyText(url);
  }
}

/** Copies text to the clipboard, falling back to a selectable field. @created Claude (claude-opus-5-5) — 2026-12-21 */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const dialog = el('dialog', 'add-dialog');
    const field = el('input');
    field.readOnly = true;
    field.value = text;
    const close = el('button', 'button', 'Done');
    close.type = 'button';
    close.addEventListener('click', () => { dialog.close(); dialog.remove(); });
    dialog.append(el('h2', 'add-title', 'Copy your link'), field, close);
    document.body.append(dialog);
    dialog.showModal();
    field.select();
    return false;
  }
}

/** Renders the editor for the person's own draft. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderEditor(root, actions) {
  const list = loadDraft();
  let warnedSave = false;
  let stillLookups = 0;
  const heroTitle = el('h1', 'hero-title');

  const save = () => {
    heroTitle.textContent = headerTitle(list);
    if (!saveDraft(list) && !warnedSave) {
      warnedSave = true;
      showToast("Changes can't be saved in this browser. Your list still works until you close the tab.", { duration: 6000 });
    }
  };

  const shareUrl = async () => `${location.origin}${location.pathname}${await shareHash(list)}`;

  const share = el('button', 'button button-primary', 'Share');
  share.type = 'button';
  share.addEventListener('click', async () => {
    if (list.items.length === 0) {
      showToast('Add something first, then you can share your list.', { beside: share });
      return;
    }
    const url = await shareUrl();
    const copied = await copyLink(url, headerTitle(list));
    const long = url.length > LONG_LINK ? ' This link is long. Some chat apps cut long links, so try it before sending.' : '';
    const extra = `${stillLookups > 0 ? STILLS_PENDING : ''}${long}`;
    if (copied) showToast(`Link copied.${extra}`, { duration: extra ? 6000 : 3000, beside: share });
    else if (extra) showToast(extra.trim(), { duration: 6000, beside: share });
  });
  const preview = el('button', 'button', 'Preview');
  preview.type = 'button';
  preview.addEventListener('click', async () => {
    if (list.items.length === 0) {
      showToast('Add something first, then you can share your list.', { beside: preview });
      return;
    }
    if (stillLookups > 0) showToast('Some backgrounds are still loading. Preview again in a moment to see them.', { duration: 6000, beside: preview });
    window.open(await shareUrl(), '_blank', 'noopener');
  });
  actions.replaceChildren(preview, share);

  // Header
  const hero = el('section', 'hero');
  hero.append(heroTitle);
  const fields = el('div', 'header-fields');
  const name = textField('Your name', { value: list.name, max: 60, placeholder: 'Alex', onInput: (v) => { list.name = v.trim(); save(); } });
  const yearLabel = el('label', 'field field-year');
  const year = el('input');
  year.type = 'number';
  year.min = '1900';
  year.max = '2100';
  year.value = String(list.year);
  year.addEventListener('input', () => {
    const value = Number(year.value);
    if (Number.isInteger(value) && value >= 1900 && value <= 2100) {
      list.year = value;
      save();
    }
  });
  yearLabel.append(el('span', 'field-label', 'Year'), year);
  const title = textField('Title override', { value: list.title, max: 120, placeholder: '', onInput: (v) => { list.title = v.trim(); save(); } });
  const intro = textField('Intro', { value: list.intro, max: 160, placeholder: 'A year in things', onInput: (v) => { list.intro = v.trim(); save(); } });
  const syncTitlePlaceholder = () => { title.input.placeholder = headerTitle({ ...list, title: '' }); };
  name.input.addEventListener('input', syncTitlePlaceholder);
  year.addEventListener('input', syncTitlePlaceholder);
  syncTitlePlaceholder();
  const rankedLabel = el('label', 'toggle');
  const ranked = el('input');
  ranked.type = 'checkbox';
  ranked.checked = list.ranked;
  ranked.addEventListener('change', () => { list.ranked = ranked.checked; save(); renderShelves(); });
  rankedLabel.append(ranked, el('span', '', 'Show as ranked (#1, #2, #3 in each category, in the order of your cards)'));
  const rankedRow = el('div', 'toggle-row');
  const help = el('span', 'help');
  const helpButton = el('button', 'icon-button help-button', '?');
  helpButton.type = 'button';
  helpButton.setAttribute('aria-label', 'What ranking adds');
  helpButton.setAttribute('aria-describedby', 'ranked-help');
  const tip = el('span', 'tooltip', 'Also adds a “The best of the best” section to the top of your shared page, with your #1 from each category.');
  tip.id = 'ranked-help';
  tip.setAttribute('role', 'tooltip');
  help.append(helpButton, tip);
  rankedRow.append(rankedLabel, help);
  fields.append(name.label, yearLabel, title.label, intro.label, rankedRow);
  hero.append(fields);

  const shelvesBox = el('div', 'shelves');
  const artOf = new WeakMap();
  const handPicked = new WeakSet();

  /** Sets an item's image and redraws only its artwork, so typing in its card isn't interrupted. @created Claude (claude-opus-5-6) — 2026-12-22 */
  const setImage = (item, img) => {
    item.img = img;
    save();
    const old = artOf.get(item);
    const art = renderArt(item);
    art.append(...old.querySelectorAll('.rank'));
    old.replaceWith(art);
    artOf.set(item, art);
  };

  /** Looks for a better image in the background, without replacing a hand-picked one. An item removed meanwhile still gets it, ready for Undo. @created Claude (claude-opus-5-6) — 2026-12-22 */
  const autoFill = async (item) => {
    const before = item.img;
    const img = await fillImage(item);
    if (img && item.img === before && !handPicked.has(item)) setImage(item, img);
  };

  /** Finds stills for items' shared page backgrounds. Ones that arrive after the editor is left are dropped. @created Claude (claude-opus-5-6) — 2026-12-22 */
  const fillStills = async (items) => {
    stillLookups += 1;
    await findStills(items, (item, bg) => {
      if (!heroTitle.isConnected) return;
      item.bg = bg;
      save();
    });
    stillLookups -= 1;
  };

  const renderShelves = () => {
    const scrolled = [...shelvesBox.querySelectorAll('.shelf-row')].map((row) => row.scrollLeft);
    shelvesBox.replaceChildren(...KINDS.map((kind) => {
      const section = el('section', 'shelf');
      section.append(el('h2', 'shelf-title', KIND_LABELS[kind]));
      const row = el('div', 'shelf-row');
      const items = list.items.filter((i) => i.kind === kind);
      items.forEach((item, position) => row.append(editableCard(item, position, items.length)));
      const add = el('button', `card add-tile card-${kind}`);
      add.type = 'button';
      add.append(el('span', 'add-plus', '+'), el('span', '', `Add ${SINGULAR[kind]}`));
      add.addEventListener('click', async () => {
        const item = await openAddDialog(kind, { isDuplicate: (c) => list.items.some((i) => i.kind === c.kind && i.id === c.id) });
        if (!item) return;
        list.items.push(item);
        save();
        renderShelves();
        autoFill(item);
        fillStills([item]);
      });
      row.append(add);
      section.append(row);
      return section;
    }));
    shelvesBox.querySelectorAll('.shelf-row').forEach((row, i) => { row.scrollLeft = scrolled[i] ?? 0; });
  };

  /** Moves an item some places within its own category. @created Claude (claude-opus-5-5) — 2026-12-21 */
  const move = (item, steps) => {
    moveWithinKind(list.items, item, steps);
    save();
    renderShelves();
  };

  const remove = (item) => {
    const index = list.items.indexOf(item);
    list.items.splice(index, 1);
    save();
    renderShelves();
    showToast(`Removed ${item.title || SINGULAR[item.kind]}.`, {
      duration: UNDO_MS,
      action: { label: 'Undo', run: () => { list.items.splice(index, 0, item); save(); renderShelves(); } },
    });
  };

  /** Builds an editable card for one item. @created Claude (claude-opus-5-5) — 2026-12-21 */
  const editableCard = (item, position, count) => {
    const card = el('article', `card card-edit card-${item.kind}`);
    const art = renderArt(item);
    if (list.ranked) art.append(renderRank(position + 1));
    card.append(art);
    artOf.set(item, art);
    const changeImage = el('button', 'button change-image', 'Change image');
    changeImage.type = 'button';
    changeImage.addEventListener('click', async () => {
      const img = await openImageDialog(item);
      if (img === null) return;
      handPicked.add(item);
      setImage(item, img);
    });
    const body = el('div', 'card-body');
    const titleField = textField('Title', { value: item.title, max: 120, onInput: (v) => { item.title = v.trim(); save(); showTitle(); } });
    const subField = textField(SUB_PLACEHOLDER[item.kind].replace(' (optional)', ''), {
      value: item.sub, max: 120, placeholder: SUB_PLACEHOLDER[item.kind], onInput: (v) => { item.sub = v.trim(); save(); },
    });
    const noteField = textField('Note', { value: item.note, max: 500, placeholder: 'Add a note (optional)', multiline: true, onInput: (v) => { item.note = v.trim(); save(); } });
    const tools = el('div', 'card-tools');
    const removeButton = el('button', 'icon-button small', '✕');
    removeButton.type = 'button';
    removeButton.addEventListener('click', () => remove(item));
    tools.append(removeButton);
    let grip = null;
    if (count > 1) {
      grip = el('span', 'drag-grip');
      grip.title = 'Drag to reorder';
      grip.tabIndex = 0;
      grip.setAttribute('role', 'button');
      grip.addEventListener('keydown', (event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        move(item, step);
        // Moving redraws the card, so the focus has to follow it.
        artOf.get(item).closest('.card-edit').querySelector('.drag-grip').focus();
      });
      tools.prepend(grip);
      card.classList.add('is-sortable');
      enableDrag(card, (steps) => move(item, steps));
    }
    /** Puts the title on the control labels, and on the title cover when there is no image. @created Claude (claude-opus-5-6) — 2026-12-22 */
    const showTitle = () => {
      const name = item.title || SINGULAR[item.kind];
      changeImage.setAttribute('aria-label', `Change image for ${name}`);
      removeButton.setAttribute('aria-label', `Remove ${name}`);
      grip?.setAttribute('aria-label', `Reorder ${name}, ${position + 1} of ${count}. Use the left and right arrow keys.`);
      artOf.get(item).querySelector('.title-cover')?.replaceWith(titleCover(item));
    };
    showTitle();
    body.append(changeImage, titleField.label, subField.label, noteField.label, tools);
    card.append(body);
    return card;
  };

  heroTitle.textContent = headerTitle(list);
  renderShelves();
  root.replaceChildren(hero, shelvesBox, renderCredit());
  document.title = 'Favourite Things';

  // Items added before stills existed, or whose lookup failed.
  fillStills(list.items);
}
