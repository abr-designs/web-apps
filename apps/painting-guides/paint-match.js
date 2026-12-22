// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// Paint maths shared by the viewer, tools/build-sets.mjs and the painting-guide skill, so a brand conversion gives
// the same answer everywhere. An ES module with no DOM use. Catalogue parsing, paint types and CIEDE2000 mirror
// Paint Rack (apps/warhammer-paint/index.html) so paint ids match its backups and conversions match its "Convert brand".

/** deltaE above this is a visibly different colour; such conversions are flagged "weak". */
export const WEAK_DELTA_E = 10;

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const norm = s => s.toLowerCase().replace(/colour/g, "color").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** "C0C4C6" or "#C0C4C6" to [r, g, b]. @created Claude (claude-opus-5-5), 2026-12-16 */
export const hexToRgb = h => [0, 2, 4].map(i => parseInt(h.replace("#", "").slice(i, i + 2), 16));

/** Converts sRGB to CIELAB (D65). @created Claude (claude-opus-5-5), 2026-12-16 */
export function rgbToLab([r, g, b]) {
  const lin = c => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIEDE2000 colour difference between two CIELAB colours. @created Claude (claude-opus-5-5), 2026-12-16 */
export function deltaE([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G), a2p = a2 * (1 + G);
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b, a) => { if (!a && !b) return 0; const v = Math.atan2(b, a) * deg; return v < 0 ? v + 360 : v; };
  const h1p = h(b1, a1p), h2p = h(b2, a2p);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp / 2 * rad);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p) { hbp = Math.abs(h1p - h2p) > 180 ? (h1p + h2p + (h1p + h2p < 360 ? 360 : -360)) / 2 : (h1p + h2p) / 2; }
  const T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.2 * Math.cos((4 * hbp - 63) * rad);
  const dTh = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + 0.015 * (Lbp - 50) ** 2 / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTh * rad) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

/**
 * Conversion group: washes swap with washes, contrast-style paints with contrast-style, everything else with
 * standard paints, and metallics only with metallics of the same group. Same rule as Paint Rack.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function paintType(paint) {
  const r = (paint.range || "").toLowerCase();
  const kind = /wash|shade|ink/.test(r) ? "wash" : /contrast|speedpaint/.test(r) ? "contrast" : "standard";
  return (paint.metal ? "metallic " : "") + kind;
}

function makePaint(brand, range, name, hex, metal, code) {
  const p = { id: slug(`${brand}-${range}-${code || ""}-${name}`), brand, range, name, code: code || "", hex: hex.replace("#", "").toUpperCase(), metal: !!metal };
  p.type = paintType(p);
  p.lab = rgbToLab(hexToRgb(p.hex));
  return p;
}

/**
 * Parses Paint Rack's PAINT_COLLECTIONS ("code:Name|hex|m" lines) and its saved custom paints into one list.
 * Custom paints keep their stored id, as Paint Rack does, so owned lists still point at them.
 * Hex values are upper case without "#".
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function parseCatalog(collections, custom = []) {
  const paints = [];
  for (const col of Array.isArray(collections) ? collections : []) {
    for (const line of col.paints.split("\n")) {
      const t = line.trim();
      if (!t) continue;
      const [left, hex, flag] = t.split("|");
      if (!hex) continue;
      let code = "", name = left;
      const ci = left.indexOf(":");
      if (ci > 0) { code = left.slice(0, ci); name = left.slice(ci + 1); }
      paints.push(makePaint(col.brand, col.range, name, hex, flag === "m", code));
    }
  }
  for (const c of Array.isArray(custom) ? custom : []) {
    if (!c || !c.name || !/^#?[0-9a-f]{6}$/i.test(c.hex || "")) continue;
    const p = makePaint(c.brand || "Custom", c.range || "Custom", c.name, c.hex, c.metal, c.code);
    p.id = String(c.id || "custom-" + slug(`${p.brand}-${p.range}-${p.name}`));
    p.custom = true;
    paints.push(p);
  }
  return paints;
}

/**
 * Closest paint of the same type in `brand` by CIEDE2000. Returns the original with flag "none" when the brand has
 * no paint of that type, and flag "weak" when the best match is over WEAK_DELTA_E.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function convert(paint, brand, catalog) {
  if (paint.brand === brand) return { paint, deltaE: 0, flag: null };
  const type = paint.type || paintType(paint);
  const lab = paint.lab || rgbToLab(hexToRgb(paint.hex));
  let best = null, bestD = Infinity;
  for (const p of catalog) {
    if (p.brand !== brand || p.type !== type) continue;
    const d = deltaE(lab, p.lab);
    if (d < bestD) { best = p; bestD = d; }
  }
  if (!best) return { paint, deltaE: null, flag: "none" };
  return { paint: best, deltaE: Math.round(bestD * 10) / 10, flag: bestD > WEAK_DELTA_E ? "weak" : null };
}

const ALIASES = { Citadel: ["games workshop", "gw"], "Army Painter": ["the army painter", "ap"], AK: ["ak interactive"] };
const wordsOf = p => new Set([...norm(p.brand).split(" "), ...(ALIASES[p.brand] || []).flatMap(a => a.split(" ")), ...norm(p.range).split(" ")]);

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/**
 * Resolves a written paint ("Nuln Oil", "Citadel Shade Nuln Oil", "70.965 Prussian Blue") to a catalogue paint:
 * product code first, then exact name (any leading words must be brand or range words), then an edit distance of
 * 2 or less, which comes back with guess true. Ties prefer the longer name, then `fromBrand`.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function resolveName(text, catalog, fromBrand = null) {
  const code = text.trim().match(/^(\d{2}\.\d{3}|AK\d+)\b/i);
  if (code) {
    const hit = catalog.find(p => p.code.toLowerCase() === code[1].toLowerCase());
    if (hit) return { paint: hit, guess: false };
  }
  const L = norm(text), words = L.split(" ");
  const prefixOk = (p, size) => { const w = wordsOf(p); return words.slice(0, Math.max(0, words.length - size)).every(x => w.has(x)); };
  const rank = (a, b) => b.n.length - a.n.length || (b.p.brand === fromBrand) - (a.p.brand === fromBrand);
  const cands = catalog.map(p => ({ p, n: norm(p.name) }));
  let hits = cands.filter(c => (L === c.n || L.endsWith(" " + c.n)) && prefixOk(c.p, c.n.split(" ").length));
  if (hits.length) return { paint: hits.sort(rank)[0].p, guess: false };
  hits = cands.map(c => {
    const size = c.n.split(" ").length;
    return { ...c, d: c.n.length >= 6 && prefixOk(c.p, size) ? editDistance(words.slice(-size).join(" "), c.n) : 99 };
  }).filter(c => c.d <= 2);
  if (hits.length) return { paint: hits.sort((a, b) => a.d - b.d || rank(a, b))[0].p, guess: true };
  return null;
}

/** One line of Paint Rack's "Paste a list": code and name, or brand, range and name. @created Claude (claude-opus-5-5), 2026-12-16 */
export function pasteLine(paint) {
  return paint.code ? `${paint.code} ${paint.name}` : `${paint.brand} ${paint.range} ${paint.name}`;
}
