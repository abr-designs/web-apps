// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// Validates every instruction set under apps/painting-guides/sets/ and every DIY recipe under recipes/, and writes
// sets/index.json and recipes/index.json for the pages.
//   node apps/painting-guides/tools/build-sets.mjs           validate and write both indexes
//   node apps/painting-guides/tools/build-sets.mjs --check   validate only; exit 1 when something is invalid or an index is stale
// Images are found by name, never listed: Images/cover.webp and Images/<phase>.<step>.webp (for example Images/2.3.webp).

import { readFileSync, writeFileSync, readdirSync, existsSync, realpathSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parseCatalog } from "../paint-match.js";
import { TECHNIQUES } from "../techniques.js";
import { RECIPE_CATEGORIES } from "../recipe-categories.js";

const here = dirname(fileURLToPath(import.meta.url));
export const APP_DIR = join(here, "..");
export const SETS_DIR = join(APP_DIR, "sets");
export const RECIPES_DIR = join(APP_DIR, "recipes");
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

/** Checks the optional video or article a set or recipe comes from. @created Claude (claude-opus-5-5), 2026-12-20 */
function checkSource(source, need) {
  if (source == null) return;
  need(isObj(source) && str(source.credit) && str(source.title), "source needs credit and title");
  need(source.url == null || /^https?:\/\//i.test(source.url), "source.url must start with http:// or https://");
  need(!source.timecodes || str(source.url), "source.timecodes needs source.url");
  need(optStr(source.length), "source.length: text such as 10:29");
}

/**
 * Checks one set folder. Errors make the set unusable; warnings (missing images, unused paints) don't.
 * `catalog` is the parsed Paint Rack catalogue, used to confirm every paint id exists; `recipeSlugs` are the DIY recipes a paint can link.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function validateSet(dir, catalog, recipeSlugs = []) {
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
  checkSource(g.source, need);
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
    need(p.recipe == null || recipeSlugs.includes(p.recipe), `paints.${k}.recipe: "${p.recipe}" is not a folder in recipes/`);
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

const foldersIn = dir => existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name) : [];
// Plain code-point order, so an index is the same on every machine and locale.
const byTitle = (a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);

/**
 * Checks one recipe folder. Ingredients are either another recipe (`recipe`) or a named item, which may be a catalogue paint (`id`).
 * @created Claude (claude-opus-5-5), 2026-12-20
 */
export function validateRecipe(dir, catalog, recipeSlugs) {
  const errors = [];
  const need = (ok, msg) => { if (!ok) errors.push(msg); };
  const slug = basename(dir);
  need(SLUG.test(slug), `folder name "${slug}": lowercase letters, digits and single dashes`);

  let g;
  try { g = JSON.parse(readFileSync(join(dir, "recipe.json"), "utf8")); }
  catch (e) { return { errors: [`recipe.json: ${e.message}`], recipe: null }; }
  if (!isObj(g)) return { errors: ["recipe.json: must be an object"], recipe: null };

  need(str(g.title) && str(g.summary), "title and summary are required");
  need(typeof g.category === "string" && Object.hasOwn(RECIPE_CATEGORIES, g.category), `category: one of ${Object.keys(RECIPE_CATEGORIES).join(", ")}`);
  need(typeof g.hex === "string" && HEX.test(g.hex), "hex: the result's colour, 6-digit upper-case hex without #");
  need(optStr(g.replaces), "replaces: text, the bought paint this stands in for");
  need(optStr(g.note), "note: text");
  checkSource(g.source, need);
  const timed = !!g.source?.timecodes;

  const ids = new Set(catalog.map(p => p.id));
  need(Array.isArray(g.ingredients) && g.ingredients.length > 0, "ingredients: at least one");
  (Array.isArray(g.ingredients) ? g.ingredients : []).forEach((x, i) => {
    const at = `ingredients[${i}]`;
    if (!isObj(x)) { errors.push(`${at}: must be an object`); return; }
    if (x.recipe != null) need(recipeSlugs.includes(x.recipe), `${at}.recipe: "${x.recipe}" is not a folder in recipes/`);
    else need(str(x.name), `${at}: name or recipe is required`);
    need(x.id == null || ids.has(x.id), `${at}.id: "${x.id}" is not in Paint Rack's catalogue (leave it out for anything else)`);
    need(x.hex == null || (typeof x.hex === "string" && HEX.test(x.hex)), `${at}.hex: 6-digit upper-case hex without #`);
    need(optStr(x.amount) && optStr(x.note), `${at}: amount and note are text`);
    need(x.optional == null || typeof x.optional === "boolean", `${at}.optional: true or false`);
  });

  for (const part of ["make", "apply"]) {
    need(Array.isArray(g[part]) && g[part].length > 0, `${part}: at least one step`);
    (Array.isArray(g[part]) ? g[part] : []).forEach((s, i) => {
      const at = `${part}[${i}]`;
      if (!isObj(s)) { errors.push(`${at}: must be an object`); return; }
      need(str(s.title), `${at}: title is required`);
      need(optSec(s.t) && (timed || s.t == null), `${at}: t is whole seconds and needs source.timecodes`);
      need(strList(s.tips), `${at}: tips is a list of text`);
      need(optStr(s.note), `${at}: note is text`);
    });
  }
  return { errors, recipe: g, hasCover: existsSync(join(dir, "Images", "cover.webp")) };
}

const subRecipes = g => [...new Set(g.ingredients.map(x => x.recipe).filter(Boolean))];

/**
 * Validates every recipe folder, rejects recipes that contain themselves, and returns the recipe index sorted by title.
 * `sets` is the `sets` list from buildIndex; it fills each recipe's `guides` (which guides use it, and on which steps).
 * @created Claude (claude-opus-5-5), 2026-12-20
 */
export function buildRecipeIndex(recipesDir, catalog, sets = []) {
  const problems = [], valid = new Map();
  const slugs = foldersIn(recipesDir);
  for (const slug of slugs) {
    const r = validateRecipe(join(recipesDir, slug), catalog, slugs);
    for (const e of r.errors) problems.push({ level: "error", set: `recipes/${slug}`, msg: e });
    if (!r.errors.length) valid.set(slug, r);
  }
  const reaches = (from, target, seen = new Set()) => valid.has(from) && subRecipes(valid.get(from).recipe).some(s => s === target || (!seen.has(s) && reaches(s, target, seen.add(s))));
  for (const slug of valid.keys()) if (reaches(slug, slug)) problems.push({ level: "error", set: `recipes/${slug}`, msg: "contains itself through its ingredients" });

  const index = [...valid].map(([slug, { recipe: g, hasCover }]) => ({
    slug, title: g.title, category: g.category, summary: g.summary, hex: g.hex,
    cover: hasCover ? "Images/cover.webp" : null, credit: g.source?.credit || null,
    recipes: [...valid].filter(([, o]) => subRecipes(o.recipe).includes(slug)).map(([s]) => s).sort(),
    guides: sets.map(({ slug: set, set: s }) => ({
      slug: set, title: s.title,
      steps: s.phases.flatMap((ph, pi) => ph.steps.map((st, si) => st.paints.some(k => s.paints[k].recipe === slug) ? `${pi + 1}.${si + 1}` : null)).filter(Boolean)
    })).filter(u => u.steps.length).sort(byTitle)
  })).sort(byTitle);
  return { index, problems };
}

/**
 * Validates every set folder in `setsDir` and returns the directory index, sorted by title, the valid sets themselves, and every problem found.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
export function buildIndex(setsDir, catalog, recipeSlugs = []) {
  const index = [], sets = [], problems = [];
  for (const d of foldersIn(setsDir)) {
    const r = validateSet(join(setsDir, d), catalog, recipeSlugs);
    for (const e of r.errors) problems.push({ level: "error", set: d, msg: e });
    for (const w of r.warnings) problems.push({ level: "warning", set: d, msg: w });
    if (!r.errors.length) { index.push(summarize(d, r.set, r.hasCover)); sets.push({ slug: d, set: r.set }); }
  }
  index.sort(byTitle);
  return { index, sets, problems };
}

export const serialize = index => JSON.stringify(index, null, 2) + "\n";

// Run as a script only; importing this file (tests, other tools) must not run the CLI.
const isMain = () => { try { return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]); } catch { return false; } };
if (isMain()) {
  const check = process.argv.includes("--check");
  const catalog = loadCatalog();
  const guides = buildIndex(SETS_DIR, catalog, foldersIn(RECIPES_DIR));
  const recipes = buildRecipeIndex(RECIPES_DIR, catalog, guides.sets);
  const problems = [...guides.problems, ...recipes.problems];
  const outputs = [["sets", SETS_DIR, guides.index], ["recipes", RECIPES_DIR, recipes.index]].map(([name, dir, index]) => ({ name, out: join(dir, "index.json"), index }));
  for (const p of problems) console[p.level === "error" ? "error" : "warn"](`${p.level}: ${p.set}: ${p.msg}`);
  const failed = problems.some(p => p.level === "error");
  if (check) {
    const stale = outputs.filter(({ out, index }) => !existsSync(out) || readFileSync(out, "utf8").replace(/\r\n/g, "\n") !== serialize(index));
    for (const { name } of stale) console.error(`error: ${name}/index.json is out of date. Run: node apps/painting-guides/tools/build-sets.mjs`);
    process.exit(failed || stale.length ? 1 : 0);
  }
  if (failed) process.exit(1);
  for (const { name, out, index } of outputs) {
    writeFileSync(out, serialize(index));
    console.log(`Wrote ${out}: ${index.length} ${index.length === 1 ? name.slice(0, -1) : name}`);
  }
}
