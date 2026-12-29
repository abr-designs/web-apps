// Created by Claude (claude-opus-5-6)
// Date: 2026-12-29
//
// Builds and reads the part of an embed link after "#". Reel ids map to result keys; an empty key means "not rolled yet".

const DEFAULT_MAX = 16;

/** @created Claude (claude-opus-5-6) 2026-12-29 */
export function buildEmbedHash(reelIds, { active, locked, result, maxColors }) {
  const params = new URLSearchParams();
  const shown = reelIds.filter((id) => active[id]);
  for (const id of shown) params.set(id, result[id] || "");
  const locks = shown.filter((id) => locked[id] && result[id]);
  if (locks.length) params.set("lock", locks.join(","));
  params.set("max", maxColors);
  return params.toString();
}

/** @created Claude (claude-opus-5-6) 2026-12-29 */
export function parseEmbedHash(hash, reelIds, isValid) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const locks = (params.get("lock") || "").split(",").map((id) => id.trim());
  const showAll = !reelIds.some((id) => params.has(id));
  const max = Number(params.get("max"));
  const setup = {
    active: {},
    locked: {},
    result: {},
    maxColors: Number.isInteger(max) && max >= 2 && max <= 64 ? max : DEFAULT_MAX,
  };
  for (const id of reelIds) {
    const key = params.get(id);
    const valid = !!key && isValid(id, key);
    setup.active[id] = showAll || params.has(id);
    setup.locked[id] = valid && locks.includes(id);
    if (valid) setup.result[id] = key;
  }
  return setup;
}

/** Address of the widget. `colours` is light, dark or device; `readOnly` locks every reel. @created Claude (claude-opus-5-6) 2026-12-29 */
export function embedUrl(appUrl, reelIds, state, { colours, readOnly }) {
  const locked = readOnly ? Object.fromEntries(reelIds.map((id) => [id, true])) : state.locked;
  return `${appUrl}?embed=${colours}#${buildEmbedHash(reelIds, { ...state, locked })}`;
}
