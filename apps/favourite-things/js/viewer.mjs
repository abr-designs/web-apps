// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// The read-only landing page a shared link opens.

import { shelvesFor, headerTitle } from './items.mjs';
import { el, renderCard } from './cards.mjs';

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
function createOwnLink() {
  const link = el('a', 'button button-primary', 'Create your own');
  link.href = location.pathname;
  return link;
}

/** Renders the hero and one shelf per category that has items. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderViewer(root, actions, list) {
  actions.replaceChildren(createOwnLink());
  const hero = el('section', 'hero');
  hero.append(el('h1', 'hero-title', headerTitle(list)));
  if (list.intro) hero.append(el('p', 'hero-intro', list.intro));
  const shelves = shelvesFor(list).map((shelf) => {
    const section = el('section', 'shelf');
    section.append(el('h2', 'shelf-title', shelf.label));
    const row = el('div', 'shelf-row');
    row.append(...shelf.items.map((item, i) => renderCard(item, list.ranked ? i + 1 : 0)));
    section.append(row);
    return section;
  });
  root.replaceChildren(hero, ...shelves);
  document.title = headerTitle(list);
}

/** Renders a message page (bad link, old browser) with the Create your own button. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderMessage(root, actions, heading, body) {
  actions.replaceChildren(createOwnLink());
  const box = el('section', 'hero message');
  box.append(el('h1', 'hero-title', heading), el('p', 'hero-intro', body), createOwnLink());
  document.title = 'Favourite Things';
  root.replaceChildren(box);
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
export function renderViewerError(root, actions) {
  renderMessage(root, actions, 'This link looks incomplete',
    'It may have been cut off when it was shared. Ask for the link again, or make your own list.');
}

/** Shown when an out-of-date copy of the app opens a link from a newer one. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function renderNewerLinkError(root, actions) {
  renderMessage(root, actions, 'This link needs a newer version of the page',
    'It was made with a newer version of Favourite Things. Refresh the page and it should open.');
}
