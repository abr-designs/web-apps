// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// The only code that knows Paint Rack's file layout and storage key. Every app on the site shares one origin, so the
// viewer can load Paint Rack's catalogue file and read what the user saved there.

import { parseCatalog } from "./paint-match.js";

// Beside this app on the live site. A PR preview (/web-apps/dev/pr-<n>/painting-guides/) holds only the apps that PR
// changed, so there the published Paint Rack is three folders up.
const PAINT_RACK_BASES = ["../warhammer-paint/", "../../../warhammer-paint/"];
const PAINT_RACK_KEY = "paint-rack-state-v1";

let loading = null;

function injectCatalog(base) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = base + "paints.js";
    s.onload = () => window.PAINT_COLLECTIONS ? resolve() : reject(new Error("paints.js defined no collections"));
    s.onerror = () => reject(new Error("paints.js failed to load"));
    document.head.appendChild(s);
  });
}

/** Loads the catalogue from the first folder that has it and returns that folder. @created Claude (claude-opus-5-5), 2026-12-20 */
async function findPaintRack() {
  for (const base of PAINT_RACK_BASES) {
    try { await injectCatalog(base); return base; } catch {}
  }
  throw new Error("Paint Rack not found");
}

function readState() {
  try {
    const s = JSON.parse(localStorage.getItem(PAINT_RACK_KEY) || "null");
    return {
      custom: Array.isArray(s?.custom) ? s.custom : [],
      hidden: Array.isArray(s?.hiddenBrands) ? s.hiddenBrands : []
    };
  } catch {
    return { custom: [], hidden: [] };
  }
}

/**
 * Loads Paint Rack's catalogue (plus the user's custom paints). Which paints the user owns stays in Paint Rack. `brands` leaves out brands the user
 * hid in Paint Rack, and `base` is Paint Rack's folder, for its logo paths. Resolves null when the catalogue can't
 * load; the viewer then shows the set's original paints.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function loadPaintRack() {
  return loading || (loading = findPaintRack().then(base => {
    const { custom, hidden } = readState();
    const catalog = parseCatalog(window.PAINT_COLLECTIONS, custom);
    return { base, catalog, brands: [...new Set(catalog.filter(p => !p.custom && !hidden.includes(p.brand)).map(p => p.brand))] };
  }).catch(() => null));
}
