// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// Boots the page in viewer or editor mode from the URL fragment, or as the compact view for another site's frame.

import { decodeList, NewerVersionError } from './codec.mjs';
import { sanitizeList } from './items.mjs';
import { modeFor } from './draft.mjs';
import { initTheme } from './theme.mjs';
import { renderWidget, renderWidgetMessage } from './widget.mjs';
import { renderViewer, renderViewerError, renderNewerLinkError, renderMessage, resetViewer } from './viewer.mjs';

const root = document.getElementById('app');
const actions = document.getElementById('actions');

/** Shows the compact view, never the editor: a link that lost its list on the way gets a message. @created Claude (claude-opus-5-6) — 2026-12-23 */
async function bootWidget() {
  try {
    const route = modeFor(location.hash);
    const list = sanitizeList(await decodeList(route.payload, route.version));
    if (list.items.length === 0) throw new Error('No items');
    renderWidget(root, list);
  } catch {
    renderWidgetMessage(root, "This list didn't open. Copy a new embed link from Favourite Things and paste it here.");
  }
}

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
async function boot() {
  if ('embed' in document.documentElement.dataset) {
    await bootWidget();
    return;
  }
  resetViewer();
  if (typeof CompressionStream === 'undefined') {
    renderMessage(root, actions, "This browser can't open favourites links", 'Try a recent version of Chrome, Edge, Firefox, or Safari.');
    return;
  }
  const route = modeFor(location.hash);
  document.body.dataset.mode = route.mode;
  if (route.mode === 'view') {
    try {
      const list = sanitizeList(await decodeList(route.payload, route.version));
      if (list.items.length === 0) renderViewerError(root, actions);
      else renderViewer(root, actions, list);
    } catch (error) {
      if (error instanceof NewerVersionError) renderNewerLinkError(root, actions);
      else renderViewerError(root, actions);
    }
    window.scrollTo(0, 0);
    return;
  }
  const { renderEditor } = await import('./editor.mjs');
  renderEditor(root, actions);
}

initTheme(document.getElementById('theme-toggle'));
window.addEventListener('hashchange', boot);
boot();
