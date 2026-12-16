// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// The only code that knows Paint Rack's file layout and storage key. Every app on the site shares one origin, so the
// viewer can load Paint Rack's catalogue file and read what the user saved there.

import { parseCatalog } from "./paint-match.js";

const PAINT_RACK_BASE = "../warhammer-paint/";
const PAINT_RACK_KEY = "paint-rack-state-v1";

let loading = null;

function injectCatalog() {
  if (window.PAINT_COLLECTIONS) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = PAINT_RACK_BASE + "paints.js";
    s.onload = () => window.PAINT_COLLECTIONS ? resolve() : reject(new Error("paints.js defined no collections"));
    s.onerror = () => reject(new Error("paints.js failed to load"));
    document.head.appendChild(s);
  });
}

function readState() {
  try {
    const s = JSON.parse(localStorage.getItem(PAINT_RACK_KEY) || "null");
    return {
      owned: Array.isArray(s?.owned) ? s.owned.filter(x => typeof x === "string") : [],
      custom: Array.isArray(s?.custom) ? s.custom : [],
      hidden: Array.isArray(s?.hiddenBrands) ? s.hiddenBrands : []
    };
  } catch {
    return { owned: [], custom: [], hidden: [] };
  }
}

/**
 * Loads Paint Rack's catalogue (plus the user's custom paints) and owned list. `brands` leaves out brands the user
 * hid in Paint Rack. Resolves null when the catalogue can't
 * load, for example in a PR preview without Paint Rack beside it; the viewer then shows the set's original paints.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function loadPaintRack() {
  return loading || (loading = injectCatalog().then(() => {
    const { owned, custom, hidden } = readState();
    const catalog = parseCatalog(window.PAINT_COLLECTIONS, custom);
    return { catalog, owned: new Set(owned), brands: [...new Set(catalog.filter(p => !p.custom && !hidden.includes(p.brand)).map(p => p.brand))] };
  }).catch(() => null));
}
