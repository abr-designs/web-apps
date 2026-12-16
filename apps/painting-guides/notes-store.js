// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// The user's adjustments to one set, kept in one cookie per set: "pg-<slug>", scoped to the app's folder, one-year
// expiry, SameSite=Lax, JSON value URI-encoded. Shape:
//   { brand, swaps: { paintKey: paintId }, steps: { "2.3": { note, amounts: { paintKey: text }, swaps: { paintKey: paintId } } } }
// brand is absent for the set's suggested brand, ORIGINALS to show the set's own paints, or a catalogue brand name.

/** Encoded name plus value over this size is not saved: under the ~4096-byte limit, leaving room for attributes. */
export const MAX_BYTES = 3800;
/** The size meter turns to a warning at this share of MAX_BYTES. */
export const WARN_RATIO = 0.8;
/** brand value meaning "show the set's original paints". */
export const ORIGINALS = "original";

const YEAR = 365 * 24 * 60 * 60;
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const filled = o => isObj(o) && Object.keys(o).length > 0;

function blank() { return { swaps: {}, steps: {} }; }

/** Drops empty notes, amounts, swaps and steps so the cookie holds only what the user set. */
function prune(n) {
  const out = {};
  if (typeof n.brand === "string" && n.brand) out.brand = n.brand;
  const swaps = Object.fromEntries(Object.entries(isObj(n.swaps) ? n.swaps : {}).filter(([, v]) => typeof v === "string" && v));
  if (filled(swaps)) out.swaps = swaps;
  const steps = {};
  for (const [id, s] of Object.entries(isObj(n.steps) ? n.steps : {})) {
    if (!isObj(s)) continue;
    const e = {};
    if (typeof s.note === "string" && s.note.trim()) e.note = s.note;
    const amounts = Object.fromEntries(Object.entries(isObj(s.amounts) ? s.amounts : {}).filter(([, v]) => typeof v === "string" && v.trim()));
    if (filled(amounts)) e.amounts = amounts;
    const sw = Object.fromEntries(Object.entries(isObj(s.swaps) ? s.swaps : {}).filter(([, v]) => typeof v === "string" && v));
    if (filled(sw)) e.swaps = sw;
    if (filled(e)) steps[id] = e;
  }
  if (filled(steps)) out.steps = steps;
  return out;
}

/** The folder of the current page, so the cookie reaches every page of the app and no other app. */
function pageFolder(doc) {
  const p = doc.location?.pathname || "/";
  return p.slice(0, p.lastIndexOf("/") + 1) || "/";
}

/**
 * Notes for one set. `doc` defaults to the page's document; tests pass a stand-in with a cookie property.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function createNotesStore(slug, { doc = globalThis.document, path = pageFolder(doc) } = {}) {
  const name = "pg-" + slug;
  // The cookie's name counts toward the browser's limit too.
  const limit = MAX_BYTES - name.length;
  const raw = () => {
    for (const part of String(doc.cookie || "").split(/;\s*/)) {
      const i = part.indexOf("=");
      if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
    }
    return "";
  };
  const write = (value, maxAge) => { doc.cookie = `${name}=${value}; Path=${path}; Max-Age=${maxAge}; SameSite=Lax`; };

  return {
    /** Saved notes, or the empty shape when there is no cookie or it can't be read. */
    get() {
      try {
        const v = raw();
        const n = v ? JSON.parse(decodeURIComponent(v)) : null;
        return isObj(n) ? { ...blank(), ...prune(n) } : blank();
      } catch {
        return blank();
      }
    },
    /** Applies fn to a copy and saves it when it fits MAX_BYTES; ok false leaves the saved value as it was. */
    update(fn) {
      const copy = JSON.parse(JSON.stringify(this.get()));
      const next = prune(fn(copy) || copy);
      if (!filled(next)) { write("", 0); return { ok: true, bytes: 0 }; }
      const value = encodeURIComponent(JSON.stringify(next));
      if (value.length > limit) return { ok: false, bytes: value.length };
      write(value, YEAR);
      // Blocked cookies, or a browser that drops the write, leave the old value: report that as not saved.
      if (raw() !== value) return { ok: false, bytes: value.length };
      return { ok: true, bytes: value.length };
    },
    /** Size of the saved encoded value, for the meter. */
    bytes() { return raw().length; }
  };
}
