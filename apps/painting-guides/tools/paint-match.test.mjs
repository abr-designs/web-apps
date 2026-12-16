// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// Tests for paint-match.js against Paint Rack's real catalogue. Run: node --test apps/painting-guides/tools/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parseCatalog, paintType, deltaE, convert, resolveName, pasteLine, WEAK_DELTA_E } from "../paint-match.js";

const ctx = { window: {} };
vm.runInNewContext(readFileSync(new URL("../../warhammer-paint/paints.js", import.meta.url), "utf8"), ctx);
const catalog = parseCatalog(ctx.window.PAINT_COLLECTIONS);
const byId = new Map(catalog.map(p => [p.id, p]));

test("ids follow Paint Rack's slug of brand, range, code and name", () => {
  assert.ok(byId.has("citadel-shade-nuln-oil"));
  const silver = byId.get("vallejo-game-color-72-052-silver");
  assert.ok(silver, "coded paint id includes its code");
  assert.equal(silver.code, "72.052");
  assert.equal(silver.metal, true);
  assert.equal(silver.hex, "C0C4C6");
});

test("custom paints keep their stored id", () => {
  const custom = [{ id: "custom-abc", brand: "Mine", range: "Pots", name: "Mud", hex: "#5a4632" }, { name: "Broken", hex: "nope" }];
  const list = parseCatalog([], custom);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "custom-abc");
  assert.equal(list[0].hex, "5A4632");
});

test("paintType groups washes, contrasts and metallics", () => {
  assert.equal(paintType({ range: "Shade", metal: false }), "wash");
  assert.equal(paintType({ range: "Speedpaint 2.0", metal: false }), "contrast");
  assert.equal(paintType({ range: "Game Color", metal: true }), "metallic standard");
  assert.equal(paintType({ range: "Base", metal: false }), "standard");
});

test("deltaE is zero for equal colours and matches a published CIEDE2000 pair", () => {
  assert.equal(deltaE([50, 10, 10], [50, 10, 10]), 0);
  // Sharma, Wu and Dalal (2005) test pair 1: expected 2.0425.
  assert.ok(Math.abs(deltaE([50, 2.6772, -79.7751], [50, 0, -82.7485]) - 2.0425) < 1e-4);
});

test("convert picks the closest paint of the same type in the brand", () => {
  const nuln = byId.get("citadel-shade-nuln-oil");
  const r = convert(nuln, "Vallejo", catalog);
  assert.equal(r.paint.brand, "Vallejo");
  assert.equal(r.paint.type, "wash");
  for (const p of catalog.filter(p => p.brand === "Vallejo" && p.type === "wash")) assert.ok(deltaE(nuln.lab, p.lab) >= r.deltaE - 0.05);
});

test("convert keeps a metallic within metallics", () => {
  const r = convert(byId.get("vallejo-game-color-72-052-silver"), "Citadel", catalog);
  assert.equal(r.paint.brand, "Citadel");
  assert.ok(r.paint.metal);
});

test("convert flags none when the brand has no paint of that type", () => {
  const ghost = { id: "x", brand: "Other", range: "Shade", name: "Ghost", hex: "102030", metal: true };
  const r = convert(ghost, "Vallejo", [...catalog.filter(p => p.brand === "Vallejo" && !p.metal)]);
  assert.equal(r.flag, "none");
  assert.equal(r.paint, ghost);
});

test("convert flags weak when the best match is far", () => {
  const pink = { id: "p", brand: "Other", range: "Base", name: "Hot pink", hex: "FF00FF", metal: false };
  const r = convert(pink, "Greys", parseCatalog([{ brand: "Greys", range: "Base", paints: "Grey|808080" }]));
  assert.equal(r.paint.name, "Grey");
  assert.ok(r.deltaE > WEAK_DELTA_E);
  assert.equal(r.flag, "weak");
});

test("convert returns the paint unchanged when already in the brand", () => {
  const nuln = byId.get("citadel-shade-nuln-oil");
  assert.deepEqual(convert(nuln, "Citadel", catalog), { paint: nuln, deltaE: 0, flag: null });
});

test("resolveName finds by code, exact name, brand prefix and near spelling", () => {
  assert.equal(resolveName("72.052 Silver", catalog).paint.id, "vallejo-game-color-72-052-silver");
  assert.equal(resolveName("Nuln Oil", catalog).paint.id, "citadel-shade-nuln-oil");
  assert.equal(resolveName("Citadel Shade Nuln Oil", catalog).paint.id, "citadel-shade-nuln-oil");
  const guess = resolveName("Nulln Oil", catalog);
  assert.equal(guess.paint.id, "citadel-shade-nuln-oil");
  assert.equal(guess.guess, true);
  assert.equal(resolveName("Definitely not a paint", catalog), null);
});

test("pasteLine uses the code when there is one", () => {
  assert.equal(pasteLine(byId.get("vallejo-game-color-72-052-silver")), "72.052 Silver");
  assert.equal(pasteLine(byId.get("citadel-shade-nuln-oil")), "Citadel Shade Nuln Oil");
});
