// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// Tests for build-sets.mjs on throwaway set folders. Run: node --test apps/painting-guides/tools/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateSet, validateRecipe, buildIndex, buildRecipeIndex, loadCatalog } from "./build-sets.mjs";
import { parseCatalog } from "../paint-match.js";

const catalog = parseCatalog([
  { brand: "Citadel", range: "Shade", paints: "Nuln Oil|14100E" },
  { brand: "Vallejo", range: "Game Color", paints: "72.052:Silver|C0C4C6|m" }
]);

const goodSet = () => ({
  title: "Test Set", model: "Guardsmen",
  source: { credit: "Someone", title: "A video", url: "https://example.com/v", length: "10:00", timecodes: true },
  suggestedBrand: "Vallejo",
  paints: {
    nuln: { id: "citadel-shade-nuln-oil", name: "Nuln Oil", hex: "14100E", metal: false },
    primer: { id: null, name: "Grey spray primer", hex: "3D4B4D", metal: false }
  },
  phases: [{ short: "Prime", title: "Prime it", summary: "Spray.", start: 0, end: 60, tips: [{ n: "Thin", p: "Short passes.", t: 10 }],
    steps: [{ title: "Prime", area: "All", paints: ["primer"], t: 5 }, { title: "Shade", area: "All", paints: ["nuln"], amounts: { nuln: "a drop" }, t: 30 }] }]
});

const goodRecipe = (...recipes) => ({
  title: "Test Wash", category: "wash", summary: "A brown wash.", hex: "4A3426",
  ingredients: [{ id: "citadel-shade-nuln-oil", name: "Nuln Oil", hex: "14100E" }, { name: "Water", amount: "a little", optional: true }, ...recipes.map(recipe => ({ recipe }))],
  make: [{ title: "Mix it", tips: ["Stir well."] }], apply: [{ title: "Brush it on" }]
});

function makeSets(sets, file = "set.json") {
  const root = mkdtempSync(join(tmpdir(), "pg-sets-"));
  for (const [slug, data, images = []] of sets) {
    const dir = join(root, slug);
    mkdirSync(join(dir, "Images"), { recursive: true });
    writeFileSync(join(dir, file), typeof data === "string" ? data : JSON.stringify(data));
    for (const f of images) writeFileSync(join(dir, "Images", f), "x");
  }
  return root;
}

test("a valid set has no errors and warns about missing images", t => {
  const root = makeSets([["test-set", goodSet(), ["1.1.webp"]]]);
  t.after(() => rmSync(root, { recursive: true }));
  const r = validateSet(join(root, "test-set"), catalog);
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some(w => w.includes("cover.webp")));
  assert.ok(r.warnings.some(w => w.includes("step 1.2")));
});

test("unknown catalogue ids, unknown paint keys and bad amounts are errors", t => {
  const g = goodSet();
  g.paints.nuln.id = "citadel-shade-not-real";
  g.phases[0].steps[0].paints.push("ghost");
  g.phases[0].steps[0].amounts = { nuln: "a drop" };
  const root = makeSets([["bad", g]]);
  t.after(() => rmSync(root, { recursive: true }));
  const { errors } = validateSet(join(root, "bad"), catalog);
  assert.ok(errors.some(e => e.includes("citadel-shade-not-real")));
  assert.ok(errors.some(e => e.includes('unknown paint "ghost"')));
  assert.ok(errors.some(e => e.includes("amounts.nuln")));
});

test("pick must be a catalogue id and brand belongs to off-catalogue paints", t => {
  const ok = goodSet();
  ok.paints.nuln.pick = "citadel-shade-nuln-oil";
  ok.paints.primer.brand = "Citadel";
  const bad = goodSet();
  bad.paints.nuln.pick = "citadel-shade-not-real";
  bad.paints.nuln.brand = "Citadel";
  const root = makeSets([["ok", ok], ["bad", bad]]);
  t.after(() => rmSync(root, { recursive: true }));
  assert.deepEqual(validateSet(join(root, "ok"), catalog).errors, []);
  const { errors } = validateSet(join(root, "bad"), catalog);
  assert.ok(errors.some(e => e.includes("paints.nuln.pick")));
  assert.ok(errors.some(e => e.includes("paints.nuln.brand")));
});

test("techniques must be a list of known ids without repeats", t => {
  const withTechniques = v => { const g = goodSet(); g.phases[0].steps[0].techniques = v; return g; };
  const root = makeSets([["ok", withTechniques(["priming", "thinning"])], ["unknown", withTechniques(["drybrush"])], ["inherited", withTechniques(["toString"])], ["repeat", withTechniques(["priming", "priming"])], ["text", withTechniques("priming")]]);
  t.after(() => rmSync(root, { recursive: true }));
  const errorsOf = slug => validateSet(join(root, slug), catalog).errors;
  assert.deepEqual(errorsOf("ok"), []);
  assert.ok(errorsOf("unknown").some(e => e.includes('step 1.1: unknown technique "drybrush"')));
  assert.ok(errorsOf("inherited").some(e => e.includes('unknown technique "toString"')));
  assert.ok(errorsOf("repeat").some(e => e.includes("step 1.1: techniques")));
  assert.ok(errorsOf("text").some(e => e.includes("step 1.1: techniques")));
});

test("timecodes without a timed source are errors", t => {
  const g = goodSet();
  g.source.timecodes = false;
  const root = makeSets([["untimed", g]]);
  t.after(() => rmSync(root, { recursive: true }));
  assert.ok(validateSet(join(root, "untimed"), catalog).errors.some(e => e.includes("needs source.timecodes")));
});

test("broken JSON and bad folder names are errors", t => {
  const root = makeSets([["Bad_Name", goodSet()], ["broken", "{ nope"]]);
  t.after(() => rmSync(root, { recursive: true }));
  assert.ok(validateSet(join(root, "Bad_Name"), catalog).errors.some(e => e.includes("folder name")));
  assert.ok(validateSet(join(root, "broken"), catalog).errors[0].startsWith("set.json:"));
});

test("buildIndex sorts by title, counts steps, finds covers and skips invalid sets", t => {
  const b = goodSet(); b.title = "Alpha";
  const root = makeSets([["zed", goodSet(), ["cover.webp"]], ["alpha", b], ["broken", "{"]]);
  t.after(() => rmSync(root, { recursive: true }));
  const { index, problems } = buildIndex(root, catalog);
  assert.deepEqual(index.map(s => s.slug), ["alpha", "zed"]);
  assert.equal(index[1].cover, "Images/cover.webp");
  assert.equal(index[0].cover, null);
  assert.equal(index[0].phases, 1);
  assert.equal(index[0].steps, 2);
  assert.deepEqual(index[0].swatches, ["3D4B4D", "14100E"]);
  assert.ok(problems.some(p => p.level === "error" && p.set === "broken"));
});

test("a paint's recipe must be a known recipe", t => {
  const g = goodSet();
  g.paints.nuln.recipe = "test-wash";
  const root = makeSets([["linked", g]]);
  t.after(() => rmSync(root, { recursive: true }));
  assert.deepEqual(validateSet(join(root, "linked"), catalog, ["test-wash"]).errors, []);
  assert.ok(validateSet(join(root, "linked"), catalog).errors.some(e => e.includes("paints.nuln.recipe")));
});

test("recipes with unknown paints, recipes or categories, or missing parts are errors", t => {
  const bad = goodRecipe("ghost");
  bad.category = "toString";
  bad.ingredients[0].id = "citadel-shade-not-real";
  bad.ingredients.push({ amount: "some" });
  bad.make[0].t = 5;
  bad.apply = [];
  const root = makeSets([["ok", goodRecipe()], ["bad", bad], ["broken", "{"]], "recipe.json");
  t.after(() => rmSync(root, { recursive: true }));
  const errorsOf = slug => validateRecipe(join(root, slug), catalog, ["ok", "bad", "broken"]).errors;
  assert.deepEqual(errorsOf("ok"), []);
  for (const text of ["category:", "citadel-shade-not-real", '"ghost"', "name or recipe", "needs source.timecodes", "apply: at least one"]) assert.ok(errorsOf("bad").some(e => e.includes(text)), text);
  assert.ok(errorsOf("broken")[0].startsWith("recipe.json:"));
});

test("buildRecipeIndex lists the guides and recipes that use a recipe", t => {
  const g = goodSet();
  g.paints.nuln.recipe = "wash";
  const setRoot = makeSets([["guide", g]]);
  const root = makeSets([["wash", goodRecipe(), ["cover.webp"]], ["rust", { ...goodRecipe("wash"), title: "Rust", category: "rust" }]], "recipe.json");
  t.after(() => { rmSync(root, { recursive: true }); rmSync(setRoot, { recursive: true }); });
  const { index, problems } = buildRecipeIndex(root, catalog, buildIndex(setRoot, catalog, ["wash", "rust"]).sets);
  assert.deepEqual(problems, []);
  assert.deepEqual(index.map(r => r.slug), ["rust", "wash"]);
  assert.deepEqual(index[1].guides, [{ slug: "guide", title: "Test Set", steps: ["1.2"] }]);
  assert.deepEqual(index[1].recipes, ["rust"]);
  assert.equal(index[1].cover, "Images/cover.webp");
  assert.deepEqual(index[0].guides, []);
});

test("recipes that contain themselves are errors, and recipes using them are not", t => {
  const root = makeSets([["a", goodRecipe("b")], ["b", goodRecipe("a")], ["self", goodRecipe("self")], ["user", goodRecipe("a")]], "recipe.json");
  t.after(() => rmSync(root, { recursive: true }));
  const { problems } = buildRecipeIndex(root, catalog);
  assert.deepEqual(problems.map(p => p.set).sort(), ["recipes/a", "recipes/b", "recipes/self"]);
});

test("loadCatalog reads Paint Rack's real catalogue", () => {
  assert.ok(loadCatalog().some(p => p.id === "citadel-shade-nuln-oil"));
});
