// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// Tests for notes-store.js with a stand-in cookie jar. Run: node --test apps/painting-guides/tools/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { createNotesStore, MAX_BYTES } from "../notes-store.js";

/** A one-path cookie jar: records every write and returns "name=value" pairs like document.cookie. */
function fakeDoc(pathname = "/web-apps/painting-guides/set.html") {
  const jar = new Map(), writes = [];
  return {
    jar, writes,
    location: { pathname },
    get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join("; "); },
    set cookie(s) {
      writes.push(s);
      const [pair] = s.split(";");
      const i = pair.indexOf("=");
      if (/Max-Age=0\b/.test(s)) jar.delete(pair.slice(0, i)); else jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
  };
}

test("writes one cookie scoped to the app folder, for a year, SameSite=Lax", () => {
  const doc = fakeDoc();
  const store = createNotesStore("krieg", { doc });
  const r = store.update(n => { n.steps["2.3"] = { note: "Go thinner" }; });
  assert.equal(r.ok, true);
  const w = doc.writes.at(-1);
  assert.match(w, /^pg-krieg=/);
  assert.match(w, /; Path=\/web-apps\/painting-guides\/;/);
  assert.match(w, /; Max-Age=31536000;/);
  assert.match(w, /SameSite=Lax$/);
  assert.equal(store.get().steps["2.3"].note, "Go thinner");
  assert.equal(store.bytes(), r.bytes);
});

test("a write over the size limit is refused and the saved value is kept", () => {
  const doc = fakeDoc();
  const store = createNotesStore("krieg", { doc });
  store.update(n => { n.brand = "Vallejo"; });
  const before = doc.jar.get("pg-krieg");
  const r = store.update(n => { n.steps["1.1"] = { note: "x".repeat(MAX_BYTES) }; });
  assert.equal(r.ok, false);
  assert.ok(r.bytes > MAX_BYTES);
  assert.equal(doc.jar.get("pg-krieg"), before);
  assert.equal(store.get().brand, "Vallejo");
});

test("a corrupt cookie reads as empty", () => {
  const doc = fakeDoc();
  doc.jar.set("pg-krieg", "%7Bnot-json");
  assert.deepEqual(createNotesStore("krieg", { doc }).get(), { swaps: {}, steps: {} });
  doc.jar.set("pg-krieg", "%E0%A4%A");
  assert.deepEqual(createNotesStore("krieg", { doc }).get(), { swaps: {}, steps: {} });
});

test("empty entries are dropped and an empty store deletes its cookie", () => {
  const doc = fakeDoc();
  const store = createNotesStore("krieg", { doc });
  store.update(n => { n.steps["1.1"] = { note: "Keep", amounts: { nuln: " " } }; n.swaps.a = ""; });
  assert.deepEqual(store.get(), { swaps: {}, steps: { "1.1": { note: "Keep" } } });
  store.update(n => { n.steps["1.1"].note = ""; });
  assert.equal(doc.jar.has("pg-krieg"), false);
  assert.match(doc.writes.at(-1), /Max-Age=0/);
});

test("sets keep separate cookies and ignore each other", () => {
  const doc = fakeDoc();
  createNotesStore("a", { doc }).update(n => { n.brand = "AK"; });
  createNotesStore("b", { doc }).update(n => { n.brand = "Citadel"; });
  assert.equal(createNotesStore("a", { doc }).get().brand, "AK");
  assert.equal(createNotesStore("b", { doc }).get().brand, "Citadel");
});

test("a write the browser drops (cookies blocked) reports not saved", () => {
  const doc = fakeDoc();
  Object.defineProperty(doc, "cookie", { get: () => "", set: () => {} });
  const store = createNotesStore("krieg", { doc });
  assert.equal(store.update(n => { n.brand = "Vallejo"; }).ok, false);
});

test("the cookie name counts toward the size limit", () => {
  const short = createNotesStore("a", { doc: fakeDoc() });
  const long = createNotesStore("a".repeat(200), { doc: fakeDoc() });
  // A note sized so the encoded value lands between the two limits.
  const note = "x".repeat(MAX_BYTES - 100);
  assert.equal(short.update(n => { n.steps["1.1"] = { note }; }).ok, true);
  assert.equal(long.update(n => { n.steps["1.1"] = { note }; }).ok, false);
});
