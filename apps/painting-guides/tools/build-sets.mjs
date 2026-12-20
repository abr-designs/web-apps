// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// Validates every instruction set under apps/painting-guides/sets/ and writes sets/index.json for the directory page.
//   node apps/painting-guides/tools/build-sets.mjs           validate and write the index
//   node apps/painting-guides/tools/build-sets.mjs --check   validate only; exit 1 when a set is invalid or the index is stale
// Images are found by name, never listed: Images/cover.webp and Images/<phase>.<step>.webp (for example Images/2.3.webp).

import { readFileSync, writeFileSync, readdirSync, existsSync, realpathSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parseCatalog } from "../paint-match.js";
import { TECHNIQUES } from "../techniques.js";

const here = dirname(fileURLToPath(import.meta.url));
export const APP_DIR = join(here, "..");
export const SETS_DIR = join(APP_DIR, "sets");
export const CATALOG_PATH = join(APP_DIR, "..", "warhammer-paint", "paints.js");

const HEX = /^[0-9A-F]{6}$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_SWATCHES = 10;

/** Loads Paint Rack's catalogue file in a sandbox and parses it. @created Claude (claude-opus-5-5), 2026-12-16 */
export function loadCatalog(path = CATALOG_PATH) {
  const ctx = { window: {} };
  vm.runInNewContext(readFileSync(path, "utf8"), ctx);
  const catalog = parseCatalog(ctx.window.PAINT_COLLECTIONS);
  if (!catalog.length) throw new Error(`No paints found in ${path}; it should set window.PAINT_COLLECTIONS`);
  return catalog;
}

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const str = v => typeof v === "string" && v.trim() !== "";
const optStr = v => v == null || typeof v === "string";
const optSec = v => v == null || (Number.isInteger(v) && v >= 0);
const strList = v => v == null || (Array.isArray(v) && v.every(str));

/**
 * Checks one set folder. Errors make the set unusable; warnings (missing images, unused paints) don't.
 * `catalog` is the parsed Paint Rack catalogue, used to confirm every paint id exists.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function validateSet(dir, catalog) {
  const errors = [], warnings = [];
  const need = (ok, msg) => { if (!ok) errors.push(msg); };
  const slug = basename(dir);
  need(SLUG.test(slug), `folder name "${slug}": lowercase letters, digits and single dashes`);

  let g;
  try { g = JSON.parse(readFileSync(join(dir, "set.json"), "utf8")); }
  catch (e) { return { errors: [`set.json: ${e.message}`], warnings, set: null }; }
  if (!isObj(g)) return { errors: ["set.json: must be an object"], warnings, set: null };

  need(str(g.title), "title is required");
  need(optStr(g.model), "model: text");
  if (g.source != null) {
    need(isObj(g.source) && str(g.source.credit) && str(g.source.title), "source needs credit and title");
    need(g.source?.url == null || /^https?:\/\//i.test(g.source.url), "source.url must start with http:// or https://");
    need(!g.source?.timecodes || str(g.source.url), "source.timecodes needs source.url");
    need(optStr(g.source?.length), "source.length: text such as 10:29");
  }
  const timed = !!(g.source && g.source.timecodes);
  const brands = new Set(catalog.map(p => p.brand));
  need(g.suggestedBrand == null || brands.has(g.suggestedBrand), `suggestedBrand: one of ${[...brands].join(", ")}`);

  const ids = new Set(catalog.map(p => p.id));
  const paints = isObj(g.paints) ? g.paints : {};
  need(Object.keys(paints).length > 0, "paints: at least one paint");
  for (const [k, p] of Object.entries(paints)) {
    if (!isObj(p)) { errors.push(`paints.${k}: must be an object`); continue; }
    // Keys go into HTML attributes and the notes cookie, split on "|" and ",".
    need(/^[a-z0-9][a-z0-9-]*$/.test(k), `paints.${k}: key must be lowercase letters, digits and dashes`);
    need(str(p.name) && typeof p.hex === "string" && HEX.test(p.hex), `paints.${k}: name and 6-digit upper-case hex without #`);
    need(p.id === null || (typeof p.id === "string" && ids.has(p.id)), `paints.${k}.id: "${p.id}" is not in Paint Rack's catalogue (use null for an off-catalogue paint)`);
    need(p.pick == null || (g.suggestedBrand != null && p.id !== null && ids.has(p.pick)), `paints.${k}.pick: a catalogue id, on a paint with an id, in a set with a suggestedBrand`);
    need(p.brand == null || (p.id === null && str(p.brand)), `paints.${k}.brand: text, only on an off-catalogue paint`);
    need(p.metal == null || typeof p.metal === "boolean", `paints.${k}.metal: true or false`);
  }

  const used = new Set(), stepIds = [];
  need(Array.isArray(g.phases) && g.phases.length > 0, "phases: at least one phase");
  (Array.isArray(g.phases) ? g.phases : []).forEach((ph, pi) => {
    const at = `phases[${pi}]`;
    if (!isObj(ph)) { errors.push(`${at}: must be an object`); return; }
    need(str(ph.short) && str(ph.title) && str(ph.summary), `${at}: short, title and summary`);
    need(optSec(ph.start) && optSec(ph.end), `${at}: start and end are whole seconds`);
    need(timed || (ph.start == null && ph.end == null), `${at}: start and end need source.timecodes`);
    need(ph.tips == null || (Array.isArray(ph.tips) && ph.tips.every(t => isObj(t) && str(t.n) && str(t.p) && optSec(t.t) && (timed || t.t == null))), `${at}.tips: list of {n, p, t?}`);
    need(Array.isArray(ph.steps) && ph.steps.length > 0, `${at}: at least one step`);
    (Array.isArray(ph.steps) ? ph.steps : []).forEach((s, si) => {
      const id = `${pi + 1}.${si + 1}`;
      if (!isObj(s)) { errors.push(`step ${id}: must be an object`); return; }
      stepIds.push(id);
      need(str(s.title) && str(s.area) && Array.isArray(s.paints), `step ${id}: title, area and paints`);
      need(optSec(s.t) && (timed || s.t == null), `step ${id}: t is whole seconds and needs source.timecodes`);
      need(strList(s.tips), `step ${id}: tips is a list of text`);
      need(s.techniques == null || (strList(s.techniques) && new Set(s.techniques).size === s.techniques.length), `step ${id}: techniques is a list of ids without repeats`);
      for (const k of Array.isArray(s.techniques) ? s.techniques : []) need(Object.hasOwn(TECHNIQUES, k), `step ${id}: unknown technique "${k}"; use an id from techniques.js`);
      need(optStr(s.note), `step ${id}: note is text`);
      need(s.mix == null || typeof s.mix === "boolean", `step ${id}: mix is true or false`);
      for (const k of Array.isArray(s.paints) ? s.paints : []) { need(isObj(paints[k]), `step ${id}: unknown paint "${k}"`); used.add(k); }
      if (s.amounts != null) {
        need(isObj(s.amounts), `step ${id}: amounts maps paint keys to text`);
        for (const [k, v] of Object.entries(isObj(s.amounts) ? s.amounts : {})) need(str(v) && (s.paints || []).includes(k), `step ${id}: amounts.${k} must be text for a paint this step uses`);
      }
    });
  });
  for (const k of Object.keys(paints)) if (!used.has(k)) warnings.push(`paint "${k}" is not used by any step`);

  const imgDir = join(dir, "Images");
  const files = existsSync(imgDir) ? readdirSync(imgDir) : [];
  if (!files.includes("cover.webp")) warnings.push("no Images/cover.webp; the directory shows a swatch card");
  const missing = stepIds.filter(id => !files.includes(id + ".webp"));
  if (missing.length) warnings.push(`no image for step ${missing.join(", ")}; those steps show swatch cards`);
  for (const f of files) if (f !== "cover.webp" && !stepIds.some(id => f === id + ".webp")) warnings.push(`Images/${f} matches no step`);

  return { errors, warnings, set: g, hasCover: files.includes("cover.webp") };
}

/** Summary of one valid set for the directory page. @created Claude (claude-opus-5-5), 2026-12-16 */
function summarize(slug, g, hasCover) {
  const order = [];
  for (const ph of g.phases) for (const s of ph.steps) for (const k of s.paints) if (!order.includes(k)) order.push(k);
  const swatches = [...new Set(order.map(k => g.paints[k].hex))].slice(0, MAX_SWATCHES);
  return {
    slug, title: g.title, model: g.model || null,
    cover: hasCover ? "Images/cover.webp" : null,
    phases: g.phases.length, steps: g.phases.reduce((n, ph) => n + ph.steps.length, 0),
    credit: g.source?.credit || null, swatches
  };
}

/**
 * Validates every set folder in `setsDir` and returns the directory index, sorted by title, with every problem found.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function buildIndex(setsDir, catalog) {
  const index = [], problems = [];
  const dirs = existsSync(setsDir) ? readdirSync(setsDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name) : [];
  for (const d of dirs) {
    const r = validateSet(join(setsDir, d), catalog);
    for (const e of r.errors) problems.push({ level: "error", set: d, msg: e });
    for (const w of r.warnings) problems.push({ level: "warning", set: d, msg: w });
    if (!r.errors.length) index.push(summarize(d, r.set, r.hasCover));
  }
  // Plain code-point order, so the index is the same on every machine and locale.
  index.sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
  return { index, problems };
}

export const serialize = index => JSON.stringify(index, null, 2) + "\n";

// Run as a script only; importing this file (tests, other tools) must not run the CLI.
const isMain = () => { try { return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); } catch { return false; } };
if (isMain()) {
  const check = process.argv.includes("--check");
  const { index, problems } = buildIndex(SETS_DIR, loadCatalog());
  for (const p of problems) console[p.level === "error" ? "error" : "warn"](`${p.level}: ${p.set}: ${p.msg}`);
  const out = join(SETS_DIR, "index.json");
  const failed = problems.some(p => p.level === "error");
  if (check) {
    const stale = !existsSync(out) || readFileSync(out, "utf8").replace(/\r\n/g, "\n") !== serialize(index);
    if (stale) console.error("error: sets/index.json is out of date. Run: node apps/painting-guides/tools/build-sets.mjs");
    process.exit(failed || stale ? 1 : 0);
  }
  if (failed) process.exit(1);
  writeFileSync(out, serialize(index));
  console.log(`Wrote ${out}: ${index.length} set${index.length === 1 ? "" : "s"}`);
}
