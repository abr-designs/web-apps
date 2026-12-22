// Created by Claude (claude-opus-5-5)
// Date: 2026-12-21

// The person's own list, kept in localStorage, and the choice between the
// editor and the read-only view. A shared link never touches the draft.

import { sanitizeList } from './items.mjs';

const DRAFT_KEY = 'favourite-things:draft';

/** @created Claude (claude-opus-5-5) — 2026-12-21 */
export function emptyList(now = new Date()) {
  return { v: 1, name: '', year: now.getFullYear(), title: '', intro: '', ranked: false, items: [] };
}

/** Loads the saved draft, or an empty list when there is none or it can't be read. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function loadDraft(storage = globalThis.localStorage) {
  try {
    const text = storage.getItem(DRAFT_KEY);
    return text ? sanitizeList(JSON.parse(text)) : emptyList();
  } catch {
    return emptyList();
  }
}

/** Saves the draft; returns false when the browser refuses (quota, private mode). @created Claude (claude-opus-5-5) — 2026-12-21 */
export function saveDraft(list, storage = globalThis.localStorage) {
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** Picks the read-only view for "#v<N>=<payload>", else the editor. Links made before versions were added use "#d=" and are version 1. @created Claude (claude-opus-5-5) — 2026-12-21 */
export function modeFor(hash) {
  const match = String(hash).match(/^#(?:d|v(\d+))=(.+)$/);
  return match ? { mode: 'view', version: Number(match[1] ?? 1), payload: match[2] } : { mode: 'edit' };
}
