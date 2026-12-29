// Created by Claude (claude-opus-5-6)
// Date: 2026-12-29

import test from "node:test";
import assert from "node:assert/strict";
import { buildEmbedHash, embedUrl, parseEmbedHash } from "../js/embed.js";

const IDS = ["mechanic", "input", "palette"];
const parse = (hash, isValid = () => true) => parseEmbedHash(hash, IDS, isValid);

test("a built link parses back to the same setup", () => {
  const state = {
    active: { mechanic: true, input: true, palette: true },
    locked: { input: true },
    result: { mechanic: "dash", input: "one-button" },
    maxColors: 8,
  };
  const hash = buildEmbedHash(IDS, state);
  assert.equal(hash, "mechanic=dash&input=one-button&palette=&lock=input&max=8");
  assert.deepEqual(parse(`#${hash}`), {
    active: { mechanic: true, input: true, palette: true },
    locked: { mechanic: false, input: true, palette: false },
    result: { mechanic: "dash", input: "one-button" },
    maxColors: 8,
  });
});

test("inactive reels and locks without a result stay out of the link", () => {
  const hash = buildEmbedHash(IDS, {
    active: { mechanic: true, input: false, palette: true },
    locked: { input: true, palette: true },
    result: { mechanic: "dash", input: "one-button" },
    maxColors: 16,
  });
  assert.equal(hash, "mechanic=dash&palette=&max=16");
});

test("a reel left out of the link is inactive", () => {
  assert.deepEqual(parse("input=one-button").active, { mechanic: false, input: true, palette: false });
});

test("several locks are read from a comma-separated list", () => {
  const hash = buildEmbedHash(IDS, {
    active: { mechanic: true, input: true, palette: false },
    locked: { mechanic: true, input: true },
    result: { mechanic: "dash", input: "one-button" },
    maxColors: 16,
  });
  assert.deepEqual(parse(hash).locked, { mechanic: true, input: true, palette: false });
});

test("a lock on an unknown value is dropped so the reel can spin", () => {
  const setup = parse("input=gone&lock=input", () => false);
  assert.equal(setup.active.input, true);
  assert.equal(setup.locked.input, false);
  assert.equal("input" in setup.result, false);
});

test("max falls back to 16 unless it is a whole number from 2 to 64", () => {
  for (const bad of ["", "abc", "1", "65", "8.5"]) assert.equal(parse(`input=a&max=${bad}`).maxColors, 16, bad);
  assert.equal(parse("input=a").maxColors, 16);
  assert.equal(parse("input=a&max=2").maxColors, 2);
  assert.equal(parse("input=a&max=64").maxColors, 64);
});

test("a link with no known reels shows them all, unlocked", () => {
  for (const hash of ["", "#", "foo=bar"]) {
    const setup = parse(hash);
    assert.deepEqual(setup.active, { mechanic: true, input: true, palette: true });
    assert.deepEqual(setup.locked, { mechanic: false, input: false, palette: false });
  }
});

test("spaces in a hand-written lock list are ignored", () => {
  assert.equal(parse("input=a&palette=b&lock=input, palette").locked.palette, true);
});

test("an embed address carries the colours and the locks the user set", () => {
  const state = { active: { mechanic: true, input: true }, locked: { input: true }, result: { mechanic: "dash", input: "one-button" }, maxColors: 16 };
  assert.equal(embedUrl("https://x.test/jam/", IDS, state, { colours: "dark", readOnly: false }),
    "https://x.test/jam/?embed=dark#mechanic=dash&input=one-button&lock=input&max=16");
});

test("a read-only address locks every reel in play and leaves the user's own locks alone", () => {
  const state = { active: { mechanic: true, input: true }, locked: {}, result: { mechanic: "dash", input: "one-button" }, maxColors: 16 };
  const url = new URL(embedUrl("https://x.test/jam/", IDS, state, { colours: "light", readOnly: true }));
  assert.deepEqual(parse(url.hash).locked, { mechanic: true, input: true, palette: false });
  assert.deepEqual(state.locked, {});
});
