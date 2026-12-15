// Created by Claude (claude-opus-5-5)
// Date: 2026-12-11
// Run with: node --test apps/shape-extractor/tests/*.mjs

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectBoxes, extractSvg, findBackground, toPixels } from '../js/extract.js';

/** Anti-aliased blue shape on white, where inside(x, y) says what the shape covers. @created Claude (claude-opus-5-5) 2026-12-11 */
function paint(width, height, inside) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    let hits = 0;
    for (let k = 0; k < 64; k++) hits += inside((i % width) + ((k % 8) + 0.5) / 8, ((i / width) | 0) + ((k >> 3) + 0.5) / 8);
    const t = hits / 64;
    data.set([255 - 225 * t, 255 - 185 * t, 255 - 50 * t, 255], i * 4);
  }
  const image = toPixels({ data, width, height });
  return { image, background: findBackground(image) };
}

test('skips thin grid lines and keeps shapes in reading order', () => {
  const disc = (x, y, cx, cy) => Math.hypot(x - cx, y - cy) < 25;
  const { image, background } = paint(200, 200, (x, y) => (x > 99 && x < 101) || disc(x, y, 150, 48) || disc(x, y, 50, 52) || disc(x, y, 50, 150));
  const centers = detectBoxes(image, background).map((b) => [Math.round(b.x + b.w / 2), Math.round(b.y + b.h / 2)]);
  assert.deepEqual(centers, [[50, 52], [150, 48], [50, 150]]);
});

test('keeps the hole in a ring', () => {
  const { image, background } = paint(100, 100, (x, y) => Math.abs(Math.hypot(x - 50, y - 50) - 25) < 12);
  const svg = extractSvg(image, detectBoxes(image, background)[0], background);
  assert.equal(svg.match(/M/g).length, 2);
  assert.match(svg, /fill="#1e46cd"/);
});

test('a circle traces to curves at its true size', () => {
  const { image, background } = paint(100, 100, (x, y) => Math.hypot(x - 50, y - 50) < 35);
  const svg = extractSvg(image, { x: 0, y: 0, w: 100, h: 100 }, background);
  assert.ok(!/d="[^"]*L/.test(svg), svg);
  const [, , w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  assert.ok(Math.abs(w - 70) < 0.6 && Math.abs(h - 70) < 0.6, `${w} x ${h}`);
});

test('a rotated square traces to four sharp corners', () => {
  const { image, background } = paint(100, 100, (x, y) => Math.abs(x - 50) + Math.abs(y - 50) < 30);
  const svg = extractSvg(image, { x: 0, y: 0, w: 100, h: 100 }, background);
  const d = svg.match(/ d="([^"]+)"/)[1];
  assert.ok(!d.includes('C'), d);
  const n = d.match(/-?[\d.]+/g).map(Number);
  for (const [x, y] of [[50, 20], [80, 50], [50, 80], [20, 50]]) {
    assert.ok(n.some((v, i) => i % 2 === 0 && Math.hypot(v - x, n[i + 1] - y) < 0.5), `corner ${x},${y} in ${d}`);
  }
});

test('an empty box gives no SVG', () => {
  const { image, background } = paint(40, 40, () => false);
  assert.equal(extractSvg(image, { x: 0, y: 0, w: 40, h: 40 }, background), null);
});
