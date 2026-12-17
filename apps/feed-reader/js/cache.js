// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// IndexedDB cache of the last fetched lists, shown at start-up before the Worker answers.

const DB_NAME = 'feedReader';
const STORE = 'cache';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function readCache(key) {
  try {
    const db = await open();
    return await new Promise((resolve) => {
      const request = db.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function writeCache(key, value) {
  try {
    const db = await open();
    db.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key);
  } catch {
    // A missing cache only slows start-up.
  }
}
