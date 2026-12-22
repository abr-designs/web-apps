// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// The add dialog: paste a link (songs) or search by title (movies, shows, games, books).
// The game search also accepts a pasted Steam link.

import { lookupSpotify, screenProvider, searchBooks, searchGames, LookupError } from './providers.mjs';
import { el, renderArt } from './cards.mjs';

const SINGULAR = { song: 'song', movie: 'movie', show: 'show', game: 'game', book: 'book' };
const DEBOUNCE_MS = 300;
const MIN_TERM = 2;

const PASTE = {
  song: {
    label: 'Paste a Spotify link',
    placeholder: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    unsupported: 'Paste the full link from the Spotify app or open.spotify.com',
    lookup: (text) => lookupSpotify(text),
  },
};

const SEARCH = {
  movie: { label: 'Search for a movie', placeholder: 'Dune: Part Two', search: (t) => screenProvider.search(t, 'movie') },
  show: { label: 'Search for a show', placeholder: 'Severance', search: (t) => screenProvider.search(t, 'show') },
  game: {
    label: 'Search for a game, or paste a Steam link',
    placeholder: 'Blue Prince',
    unsupported: 'Only links to a game on store.steampowered.com work here. You can also search by title.',
    empty: 'No matches. Try a different spelling, or paste the game’s Steam link.',
    search: (t) => searchGames(t),
  },
  book: { label: 'Search by title or author', placeholder: 'Piranesi', search: (t) => searchBooks(t) },
};

/** Turns a lookup failure into the message shown in the dialog. @created Claude (claude-opus-5-5) — 2026-12-21 */
function errorText(error, kind) {
  const code = error instanceof LookupError ? error.code : 'network';
  if (code === 'unsupported-link') return (PASTE[kind] || SEARCH[kind]).unsupported || 'That link isn’t supported.';
  if (code === 'not-found') return "Couldn't find that one. Check the link and try again.";
  return "Couldn't reach the service. Check your connection and try again.";
}

/** Opens the add dialog for a kind; resolves the chosen item, or null when cancelled. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function openAddDialog(kind, { isDuplicate = () => false } = {}) {
  return new Promise((resolve) => {
    const dialog = el('dialog', 'add-dialog');
    const form = el('form', 'add-form');
    const heading = el('h2', 'add-title', `Add ${SINGULAR[kind]}`);
    const config = PASTE[kind] || SEARCH[kind];
    const label = el('label', 'field');
    const input = el('input');
    // A text field, so the browser's own URL check doesn't block links pasted without https://.
    input.type = PASTE[kind] ? 'text' : 'search';
    if (PASTE[kind]) input.inputMode = 'url';
    input.placeholder = config.placeholder;
    input.autocomplete = 'off';
    input.required = true;
    label.append(el('span', 'field-label', config.label), input);
    const status = el('p', 'add-status');
    status.setAttribute('role', 'status');
    const results = el('div', 'add-results');
    const buttons = el('div', 'add-buttons');
    const cancel = el('button', 'button', 'Cancel');
    cancel.type = 'button';
    buttons.append(cancel);

    let settled = false;
    const finish = (item) => {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(item);
    };
    const choose = (item) => {
      if (isDuplicate(item)) {
        status.textContent = 'That one is already on your list.';
        status.classList.add('is-error');
        return;
      }
      finish(item);
    };
    const showError = (text) => {
      status.textContent = text;
      status.classList.add('is-error');
    };
    const clearStatus = () => {
      status.textContent = '';
      status.classList.remove('is-error');
    };

    if (PASTE[kind]) {
      const add = el('button', 'button button-primary', 'Add');
      add.type = 'submit';
      buttons.append(add);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearStatus();
        status.textContent = 'Looking it up…';
        add.disabled = true;
        try {
          choose(await config.lookup(input.value));
        } catch (error) {
          showError(errorText(error, kind));
        } finally {
          add.disabled = false;
        }
      });
      input.addEventListener('input', clearStatus);
    } else {
      let timer = 0;
      let latest = 0;
      const run = async (term) => {
        const ticket = ++latest;
        status.textContent = 'Searching…';
        status.classList.remove('is-error');
        try {
          const items = await config.search(term);
          if (ticket !== latest) return;
          results.replaceChildren(...items.map((item) => {
            const row = el('button', 'result');
            row.type = 'button';
            const text = el('span', 'result-text');
            text.append(el('span', 'result-title', item.title), el('span', 'result-sub', item.sub));
            row.append(renderArt(item), text);
            row.addEventListener('click', () => choose(item));
            return row;
          }));
          status.textContent = items.length ? '' : config.empty || 'No matches. Try a different spelling.';
        } catch (error) {
          if (ticket !== latest) return;
          results.replaceChildren();
          showError(errorText(error, kind));
        }
      };
      input.addEventListener('input', () => {
        clearTimeout(timer);
        const term = input.value.trim();
        if (term.length < MIN_TERM) {
          latest++;
          results.replaceChildren();
          clearStatus();
          return;
        }
        timer = setTimeout(() => run(term), DEBOUNCE_MS);
      });
      form.addEventListener('submit', (event) => event.preventDefault());
    }

    cancel.addEventListener('click', () => finish(null));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(null);
    });
    // Close on a backdrop click only: the press and release both land outside the dialog box,
    // so clicks in its padding or a text selection that ends past the field keep it open.
    const outside = (event) => {
      const box = dialog.getBoundingClientRect();
      return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => { pressedOutside = event.target === dialog && outside(event); });
    dialog.addEventListener('click', (event) => {
      if (pressedOutside && event.target === dialog && outside(event)) finish(null);
      pressedOutside = false;
    });

    form.append(heading, label, status, results, buttons);
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();
    input.focus();
  });
}
