// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Feed Reader page: lists, read tracking, saving, digests and settings over the Worker API.

import { createApi, AuthError, ApiError } from './api.js';
import { sanitizeHtml } from './sanitize.js';
import { editionSummary, renderEdition } from './edition.js';
import { readCache, writeCache } from './cache.js';

const KEYS = { url: 'feedReader.workerUrl', pass: 'feedReader.passphrase', theme: 'feedReader.theme', pending: 'feedReader.pendingDigest' };
const READ_FLUSH_MS = 2000;
const $ = (id) => document.getElementById(id);

const state = {
  tab: 'unread',
  feedId: null,
  items: [],
  feeds: [],
  digests: [],
  edition: null,
  claudeApi: false,
  expanded: new Set(),
  readLocally: new Set(),
  pendingRead: new Set(),
  seen: new Set(),
};

let api = null;
let flushTimer = null;
let toastTimer = null;
let observer = null;

// ---------- helpers ----------

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

function timeAgo(iso) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)}m`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / 1440)}d`;
}

function youtubeId(url) {
  return url.match(/youtube\.com\/watch\?v=([\w-]+)/)?.[1] ?? null;
}

function isVideoFile(url) {
  return /\.(mp4|webm)(\?|$)/i.test(url);
}

function thumbnailFor(item) {
  for (const url of item.media) {
    const yt = youtubeId(url);
    if (yt) return `https://i.ytimg.com/vi/${yt}/mqdefault.jpg`;
    if (!isVideoFile(url) && url.startsWith('https://')) return url;
  }
  return item.summaryHtml?.match(/<img[^>]+src="(https:[^"]+)"/i)?.[1] ?? null;
}

function showToast(text, action) {
  clearTimeout(toastTimer);
  $('toast-text').textContent = text;
  const button = $('toast-action');
  button.hidden = !action;
  button.onclick = action ? () => { $('toast').hidden = true; action(); } : null;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, action ? 8000 : 5000);
}

async function call(fn) {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof AuthError) openSettings('The passphrase was not accepted. Check it and connect again.');
    else showToast(error.message || 'Something went wrong. Try again.');
    return undefined;
  }
}

// ---------- theme ----------

function syncThemeButton() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('btn-theme').innerHTML = dark ? '&#9790;' : '&#9728;';
  $('btn-theme').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}

$('btn-theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem(KEYS.theme, next);
  syncThemeButton();
});

// ---------- read tracking ----------

function queueRead(id) {
  if (state.readLocally.has(id) || state.tab !== 'unread') return;
  state.readLocally.add(id);
  state.pendingRead.add(id);
  document.querySelector(`[data-id="${id}"]`)?.classList.add('is-read');
  updateUnreadCount();
  // A fixed window: reads go out at most READ_FLUSH_MS after the first one, even while scrolling continues.
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushReads();
    }, READ_FLUSH_MS);
  }
}

// The Worker rejected these ids as invalid, so sending them again would fail the same way.
function isRejected(error) {
  return error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429;
}

async function flushReads({ keepalive = false } = {}) {
  const ids = [...state.pendingRead];
  if (ids.length === 0) return;
  state.pendingRead.clear();
  const done = await call(async () => {
    try {
      return await api.post('/items/read', { ids }, { keepalive });
    } catch (error) {
      // Keep the ids for the next flush unless the Worker rejected them as invalid.
      if (!isRejected(error)) for (const id of ids) state.pendingRead.add(id);
      throw error;
    }
  });
  if (done?.batch) showToast(`Marked ${ids.length} read`, () => undoRead(done.batch));
}

async function undoRead(batch) {
  const result = await call(() => api.post('/items/read', { undo: batch }));
  if (!result) return;
  for (const id of result.ids) state.readLocally.delete(id);
  await loadTab();
}

function watchRows() {
  observer?.disconnect();
  if (state.tab !== 'unread') return;
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const id = Number(entry.target.dataset.id);
      // Seen means fully on screen, or filling most of the screen for a row taller than it.
      const fillsView = entry.rootBounds && entry.intersectionRect.height >= entry.rootBounds.height * 0.8;
      if (entry.intersectionRatio >= 0.99 || fillsView) state.seen.add(id);
      else if (!entry.isIntersecting && state.seen.has(id) && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 60)) queueRead(id);
    }
  }, { rootMargin: '-60px 0px 0px 0px', threshold: [0, 0.8, 0.99] });
  for (const row of $('list').children) observer.observe(row);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushReads({ keepalive: true });
});

// ---------- rendering ----------

function renderMedia(item) {
  const box = el('div', { class: 'media' });
  for (const url of item.media) {
    const yt = youtubeId(url);
    if (yt) {
      const play = el('button', { class: 'yt-play', type: 'button', 'aria-label': 'Play video' },
        el('img', { src: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }),
        el('span', { text: '▶ Play video' }));
      play.addEventListener('click', () => play.replaceWith(el('iframe', {
        src: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1`,
        allow: 'autoplay; encrypted-media; picture-in-picture',
        allowfullscreen: true,
        title: 'Video',
      })));
      box.append(play);
    } else if (isVideoFile(url)) {
      box.append(el('video', { src: url, controls: true, muted: true, loop: true, playsinline: true, preload: 'metadata' }));
    } else if (url.startsWith('https://')) {
      box.append(el('img', { src: url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }));
    }
  }
  return box.children.length > 0 ? box : null;
}

function renderBody(item) {
  const body = el('div', { class: 'item-body' });
  const summary = el('div', { class: 'prose' });
  summary.innerHTML = sanitizeHtml(item.summaryHtml ?? '');
  body.append(summary);
  const media = renderMedia(item);
  if (media) body.append(media);

  const note = el('input', { class: 'note', type: 'text', placeholder: 'Note for later (optional)', value: item.note ?? '' });
  const saveButton = el('button', { type: 'button', class: item.savedAt ? 'btn-saved' : '', text: item.savedAt ? 'Update note' : 'Save' });
  saveButton.addEventListener('click', async () => {
    const ok = await call(() => api.post(`/items/${item.id}/save`, { note: note.value.trim() }));
    if (!ok) return;
    item.savedAt = item.savedAt ?? new Date().toISOString();
    item.note = note.value.trim() || null;
    showToast('Saved');
    render();
  });
  const actions = el('div', { class: 'item-actions' },
    /^https?:\/\//.test(item.url) ? el('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer', text: 'Open original ↗' }) : null,
    note,
    saveButton);
  if (item.savedAt) {
    actions.append(el('button', {
      type: 'button',
      text: 'Unsave',
      onclick: async () => {
        if (!(await call(() => api.del(`/items/${item.id}/save`)))) return;
        item.savedAt = null;
        item.note = null;
        if (state.tab === 'saved') state.items = state.items.filter((i) => i.id !== item.id);
        render();
      },
    }));
  }
  body.append(actions);
  return body;
}

function renderItem(item) {
  const open = state.expanded.has(item.id);
  const thumb = thumbnailFor(item);
  const head = el('button', { class: 'item-head', type: 'button', 'aria-expanded': String(open) },
    thumb ? el('img', { class: 'thumb', src: thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('span', { class: 'thumb' }),
    el('span', { class: 'item-text' },
      el('span', { class: 'item-title', text: item.title }),
      el('span', { class: 'item-meta', text: `${item.feedTitle ?? 'Removed source'} · ${timeAgo(item.published)}` },
        item.savedAt ? el('span', { class: 'saved-mark', text: '★ Saved' }) : null)));
  head.addEventListener('click', () => {
    if (state.expanded.has(item.id)) state.expanded.delete(item.id);
    else {
      state.expanded.add(item.id);
      queueRead(item.id);
    }
    render();
  });
  const row = el('li', { class: `item${state.readLocally.has(item.id) ? ' is-read' : ''}`, 'data-id': item.id }, head);
  if (open) row.append(renderBody(item));
  if (state.tab === 'saved' && item.note && !open) row.append(el('p', { class: 'note-text', text: item.note }));
  return row;
}

function renderDigestRow(digest) {
  const { headline, image } = editionSummary(digest.markdown);
  return el('li', { class: 'item' },
    el('button', { class: 'item-head', type: 'button', onclick: () => openEdition(digest) },
      image ? el('img', { class: 'thumb', src: image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('span', { class: 'thumb' }),
      el('span', { class: 'item-text' },
        el('span', { class: 'item-title', text: headline }),
        el('span', { class: 'item-meta', text: `${new Date(digest.created).toLocaleString()} · ${digest.itemIds.length} items` }))));
}

function visibleItems() {
  return state.feedId ? state.items.filter((i) => i.feedId === state.feedId) : state.items;
}

function updateUnreadCount() {
  if (state.tab !== 'unread') return;
  const unread = state.items.filter((i) => !state.readLocally.has(i.id)).length;
  $('count-unread').textContent = unread ? `· ${unread}` : '';
  $('btn-summarize').textContent = unread ? `Summarize unread (${unread})` : 'Summarize unread';
  $('btn-copy-prompt').textContent = unread ? `Copy for Claude (${unread})` : 'Copy for Claude';
}

function renderDigestPanel() {
  $('digest-panel').hidden = state.tab !== 'unread';
  $('btn-summarize').hidden = !state.claudeApi;
  syncPasteBox();
  const latest = state.digests[0];
  $('digest-meta').textContent = latest ? `Last written ${timeAgo(latest.created)} ago, ${latest.itemIds.length} items` : 'No digest yet';
  $('btn-digest-toggle').hidden = !latest;
}

function renderSources() {
  const list = $('source-list');
  list.replaceChildren();
  const counts = new Map();
  if (state.tab === 'unread') for (const item of state.items) counts.set(item.feedId, (counts.get(item.feedId) ?? 0) + 1);
  const entry = (id, title, error) => {
    const li = el('li', {},
      el('button', {
        type: 'button',
        'aria-current': String(state.feedId === id),
        onclick: () => { state.feedId = id; toggleDrawer(false); render(); },
      }, el('span', { text: title }), el('span', { class: 'muted small', text: id === null ? String(state.items.length || '') : String(counts.get(id) ?? '') })));
    if (error) li.append(el('div', { class: 'source-error', text: `Last check failed: ${error}` }));
    return li;
  };
  list.append(entry(null, 'All sources'));
  for (const feed of state.feeds) list.append(entry(feed.id, feed.title, feed.lastError));
}

function renderReader() {
  const reading = state.edition !== null;
  document.body.classList.toggle('reading', reading);
  $('reader').hidden = !reading;
  $('lists').hidden = reading;
  $('btn-drawer').hidden = reading;
}

function render() {
  renderReader();
  if (state.edition) {
    // Rows hidden behind the edition must not count as scrolled past.
    observer?.disconnect();
    return;
  }
  for (const tab of document.querySelectorAll('[data-tab]')) tab.setAttribute('aria-selected', String(tab.dataset.tab === state.tab));
  renderDigestPanel();
  renderSources();
  updateUnreadCount();
  $('list-actions').hidden = state.tab !== 'saved' || state.items.length === 0;

  const feed = state.feeds.find((f) => f.id === state.feedId);
  $('filter-note').hidden = !feed || state.tab === 'digests';
  $('filter-note').textContent = feed ? `Showing ${feed.title} only` : '';

  const list = $('list');
  list.replaceChildren();
  if (state.tab === 'digests') {
    for (const digest of state.digests) list.append(renderDigestRow(digest));
    $('empty').hidden = state.digests.length > 0;
    $('empty').textContent = 'Your digests will appear here. Write one from the Unread tab.';
    return;
  }
  const items = visibleItems();
  for (const item of items) list.append(renderItem(item));
  $('empty').hidden = items.length > 0;
  $('empty').textContent = { unread: 'You’re all caught up.', saved: 'Save an article to keep it here for later.', read: 'Items you read show up here.' }[state.tab];
  watchRows();
}

// ---------- data ----------

// A response that arrives after the user switched tabs is dropped, so one tab never shows another tab's items.
async function loadTab() {
  const tab = state.tab;
  if (tab === 'digests') {
    const data = await call(() => api.get('/digests'));
    if (state.tab !== tab) return;
    if (data) state.digests = data.digests;
  } else {
    const data = await call(() => api.get(`/items?state=${tab}`));
    if (!data || state.tab !== tab) return;
    state.items = data.items;
    state.expanded.clear();
    state.seen.clear();
    if (tab === 'unread') {
      state.readLocally.clear();
      writeCache('unread', data.items);
    }
  }
  render();
}

/** Reloads feeds, digests, config and the current tab; false when any request failed. @created Claude (claude-opus-5-5), 2026-12-18 */
async function loadAll() {
  const [feeds, digests, config] = await Promise.all([call(() => api.get('/feeds')), call(() => api.get('/digests')), call(() => api.get('/config'))]);
  if (feeds) state.feeds = feeds.feeds;
  if (config) state.claudeApi = config.claudeApi;
  if (digests) state.digests = digests.digests;
  await loadTab();
  return Boolean(feeds && digests && config);
}

async function afterFeedChange() {
  if (await loadAll()) renderFeedAdmin();
}

// ---------- digest ----------

let listScroll = 0;

/** Shows a digest as a front page and marks the items it covers read. @created Claude (claude-opus-5-5), 2026-12-20 */
async function openEdition(digest) {
  listScroll = window.scrollY;
  state.edition = digest;
  $('edition').innerHTML = renderEdition(digest);
  toggleDrawer(false);
  render();
  window.scrollTo(0, 0);
  $('btn-close-edition').focus({ preventScroll: true });
  // A history entry lets the browser's back button close the edition.
  history.pushState({ edition: true }, '');
  await markDigestRead(digest);
}

$('btn-close-edition').addEventListener('click', () => history.back());

window.addEventListener('popstate', () => {
  if (!state.edition) return;
  state.edition = null;
  render();
  window.scrollTo(0, listScroll);
});

// Error events do not bubble, so this listens in the capture phase.
$('edition').addEventListener('error', (event) => event.target.closest('figure')?.remove(), true);

async function markDigestRead(digest) {
  // Every item the digest covers is sent; the Worker skips ones already read.
  const unreadIds = digest.itemIds.filter((id) => !state.readLocally.has(id));
  if (unreadIds.length === 0) return;
  for (const id of unreadIds) {
    state.readLocally.add(id);
    state.pendingRead.add(id);
  }
  await flushReads();
}

$('btn-summarize').addEventListener('click', async () => {
  await flushReads();
  const button = $('btn-summarize');
  button.disabled = true;
  button.textContent = 'Writing digest…';
  const digest = await call(() => api.post('/digest'));
  button.disabled = false;
  if (!digest) return updateUnreadCount();
  await showDigest(digest);
});

function pendingDigest() {
  try {
    return JSON.parse(localStorage.getItem(KEYS.pending));
  } catch {
    return null;
  }
}

function syncPasteBox() {
  const pending = pendingDigest();
  $('paste-box').hidden = !pending;
  if (pending) $('paste-count').textContent = `${pending.itemIds.length} copied`;
}

async function showDigest(digest) {
  state.digests.unshift(digest);
  await openEdition(digest);
}

$('btn-copy-prompt').addEventListener('click', async () => {
  // Pending reads are stored first, so the prompt leaves out items just scrolled past.
  const request = flushReads().then(() => call(() => api.get('/digest/prompt')));
  let copied = false;
  try {
    // Start the clipboard write inside the click so browsers still count it as the user's action.
    const blob = request.then((data) => {
      if (!data) throw new Error('no prompt');
      return new Blob([data.prompt], { type: 'text/plain' });
    });
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    copied = true;
  } catch {
    copied = false;
  }
  const data = await request;
  if (!data) return;
  localStorage.setItem(KEYS.pending, JSON.stringify({ itemIds: data.itemIds }));
  syncPasteBox();
  $('manual-copy').hidden = copied;
  if (copied) {
    showToast(`Copied ${data.itemIds.length} items. Paste into Claude, then paste its digest back here.`);
  } else {
    $('prompt-text').value = data.prompt;
    $('prompt-text').focus();
    $('prompt-text').select();
  }
});

function clearManualCopy() {
  $('manual-copy').hidden = true;
  $('prompt-text').value = '';
}

$('btn-cancel-paste').addEventListener('click', () => {
  localStorage.removeItem(KEYS.pending);
  clearManualCopy();
  $('paste-digest').value = '';
  syncPasteBox();
});

$('paste-box').addEventListener('submit', async (event) => {
  event.preventDefault();
  const pending = pendingDigest();
  const markdown = $('paste-digest').value.trim();
  if (!pending || !markdown) return;
  const digest = await call(() => api.post('/digests', { markdown, itemIds: pending.itemIds }));
  if (!digest) return;
  localStorage.removeItem(KEYS.pending);
  $('paste-digest').value = '';
  clearManualCopy();
  await showDigest(digest);
});

$('btn-digest-toggle').addEventListener('click', () => openEdition(state.digests[0]));

// ---------- saved export ----------

$('btn-export').addEventListener('click', () => {
  const lines = ['# Saved articles', ''];
  for (const item of state.items) {
    const title = item.title.replace(/[[\]]/g, '');
    const link = /^https?:\/\//.test(item.url) ? `[${title}](${item.url.replace(/[()\s]/g, encodeURIComponent)})` : title;
    lines.push(`- ${link} (${item.feedTitle ?? 'Unknown source'}, ${item.published.slice(0, 10)})`);
    if (item.note) lines.push(`  > ${item.note.replace(/\n/g, ' ')}`);
  }
  const blob = new Blob([`${lines.join('\n')}\n`], { type: 'text/markdown' });
  const link = el('a', { href: URL.createObjectURL(blob), download: `saved-articles-${new Date().toISOString().slice(0, 10)}.md` });
  link.click();
  URL.revokeObjectURL(link.href);
});

// ---------- tabs, drawer, refresh ----------

for (const tab of document.querySelectorAll('[data-tab]')) {
  tab.addEventListener('click', async () => {
    await flushReads();
    state.tab = tab.dataset.tab;
    state.items = [];
    render();
    await loadTab();
  });
}

function toggleDrawer(open = $('drawer').hidden) {
  $('drawer').hidden = !open;
  $('btn-drawer').setAttribute('aria-expanded', String(open));
}

$('btn-drawer').addEventListener('click', () => toggleDrawer());
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') toggleDrawer(false); });

$('btn-refresh').addEventListener('click', async () => {
  showToast('Checking feeds…');
  const result = await call(() => api.post('/refresh'));
  if (!result) return;
  showToast(result.errors.length ? `${result.inserted} new, ${result.errors.length} source(s) failed` : `${result.inserted} new items`);
  await loadAll();
});

// ---------- settings ----------

function renderFeedAdmin() {
  const list = $('feed-list');
  list.replaceChildren();
  for (const feed of state.feeds) {
    list.append(el('li', {},
      el('span', { class: 'feed-name', text: feed.title, title: feed.url }),
      feed.lastError ? el('span', { class: 'error small', text: feed.lastError }) : null,
      el('button', {
        type: 'button',
        text: 'Remove',
        onclick: async () => {
          if (!confirm(`Remove ${feed.title}? Its unread items are deleted; read and saved ones stay.`)) return;
          if (!(await call(() => api.del(`/feeds/${feed.id}`)))) return;
          await afterFeedChange();
        },
      })));
  }
}

function openSettings(message) {
  $('set-url').value = localStorage.getItem(KEYS.url) ?? '';
  $('set-pass').value = localStorage.getItem(KEYS.pass) ?? '';
  $('settings-error').hidden = !message;
  $('settings-error').textContent = message ?? '';
  $('feed-admin').hidden = !api;
  if (api) renderFeedAdmin();
  if (!$('settings').open) $('settings').showModal();
}

$('btn-settings').addEventListener('click', () => openSettings());
$('btn-close-settings').addEventListener('click', () => $('settings').close());

$('settings-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = $('set-url').value.trim();
  const pass = $('set-pass').value;
  if (!url || !pass) return;
  localStorage.setItem(KEYS.url, url);
  localStorage.setItem(KEYS.pass, pass);
  api = createApi({ baseUrl: url, passphrase: pass });
  $('settings').close();
  await loadAll();
});

$('add-feed').addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = $('add-feed-url').value.trim();
  if (!(await call(() => api.post('/feeds', { url, title: new URL(url).hostname })))) return;
  $('add-feed-url').value = '';
  const refreshed = await call(() => api.post('/refresh'));
  if (refreshed) showToast(`Feed added, ${refreshed.inserted} new items`);
  await afterFeedChange();
});

$('opml-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const result = await call(async () => api.postText('/feeds/import', await file.text()));
  event.target.value = '';
  if (!result) return;
  showToast(`Imported ${result.added} feed(s)`);
  await afterFeedChange();
});

// ---------- start ----------

async function start() {
  syncThemeButton();
  const url = localStorage.getItem(KEYS.url);
  const pass = localStorage.getItem(KEYS.pass);
  const cached = await readCache('unread');
  if (cached) {
    state.items = cached;
    render();
  }
  if (!url || !pass) {
    render();
    openSettings('Connect to your Feed Reader Worker to start.');
    return;
  }
  api = createApi({ baseUrl: url, passphrase: pass });
  await loadAll();
}

start();
