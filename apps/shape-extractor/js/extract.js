// Created by Claude (claude-opus-5-5)
// Date: 2026-12-11
// Finds shapes that stand out from an image's background and turns a selected area into an SVG.

import { outlineToPath } from './outline.js';

// Colour distance at which a pixel counts as part of a shape.
const SHAPE_DIST = 24;
// Detected shapes are at least this fraction of the image's longer side, which skips labels and text.
const MIN_SIZE = 0.03;
// Detected shapes are more than this many pixels from edge to middle, which skips grid lines and lettering.
const MIN_THICKNESS = 3;
const BOX_PADDING = 4;
// Shapes closer to the background colour than this get their edges smoothed, because image noise shows more.
const LOW_CONTRAST = 100;

/** Image data as premultiplied RGBA, so a transparent background is one colour. @created Claude (claude-opus-5-5) 2026-12-11 */
export function toPixels({ data, width, height }) {
  const px = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    px[i] = data[i] * a;
    px[i + 1] = data[i + 1] * a;
    px[i + 2] = data[i + 2] * a;
    px[i + 3] = data[i + 3];
  }
  return { px, width, height };
}

/** Colour distance from pixel i to colour c. @created Claude (claude-opus-5-5) 2026-12-11 */
function distance(px, i, c) {
  const r = px[4 * i] - c[0];
  const g = px[4 * i + 1] - c[1];
  const b = px[4 * i + 2] - c[2];
  const a = px[4 * i + 3] - c[3];
  return Math.sqrt(r * r + g * g + b * b + a * a);
}

/** Most common colour among the listed pixels. @created Claude (claude-opus-5-5) 2026-12-11 */
function dominantColor(px, indices) {
  const meanOf = (list) => {
    const sum = [0, 0, 0, 0];
    for (const i of list) for (let c = 0; c < 4; c++) sum[c] += px[4 * i + c];
    return sum.map((v) => v / list.length);
  };
  const bins = new Map();
  for (const i of indices) {
    const key = (px[4 * i] >> 4) | ((px[4 * i + 1] >> 4) << 4) | ((px[4 * i + 2] >> 4) << 8) | ((px[4 * i + 3] >> 4) << 12);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(i);
  }
  let best = [];
  for (const list of bins.values()) if (list.length > best.length) best = list;
  const center = meanOf(best);
  // Averaging everything near the winning bin removes the bias from where the bin edges fall.
  return meanOf(indices.filter((i) => distance(px, i, center) < 20));
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
export function findBackground({ px, width, height }) {
  return dominantColor(px, Array.from({ length: width * height }, (_, i) => i));
}

/** 1 for every pixel that differs from the background. @created Claude (claude-opus-5-5) 2026-12-11 */
function shapeMask(px, count, background) {
  const mask = new Uint8Array(count);
  for (let i = 0; i < count; i++) if (distance(px, i, background) > SHAPE_DIST) mask[i] = 1;
  return mask;
}

/** Labels 8-connected regions of a mask. Label n belongs to regions[n - 1]. @created Claude (claude-opus-5-5) 2026-12-11 */
function labelRegions(mask, w, h) {
  const labels = new Int32Array(w * h);
  const regions = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    const pixels = [start];
    const region = { pixels, left: w, top: h, right: 0, bottom: 0 };
    regions.push(region);
    labels[start] = regions.length;
    for (let head = 0; head < pixels.length; head++) {
      const x = pixels[head] % w;
      const y = (pixels[head] / w) | 0;
      region.left = Math.min(region.left, x);
      region.right = Math.max(region.right, x + 1);
      region.top = Math.min(region.top, y);
      region.bottom = Math.max(region.bottom, y + 1);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
          const n = ny * w + nx;
          if (!mask[n] || labels[n]) continue;
          labels[n] = regions.length;
          pixels.push(n);
        }
      }
    }
  }
  return { labels, regions };
}

/** Pixels from each mask pixel to the nearest edge of the mask (1 = on the edge). @created Claude (claude-opus-5-5) 2026-12-11 */
function edgeDistance(mask, w, h) {
  const W = w + 2;
  const d = new Uint16Array(W * (h + 2));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const i = (y + 1) * W + x + 1;
      d[i] = Math.min(d[i - 1], d[i - W - 1], d[i - W], d[i - W + 1]) + 1;
    }
  }
  const out = new Uint16Array(w * h);
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = (y + 1) * W + x + 1;
      d[i] = Math.min(d[i], d[i + 1] + 1, d[i + W - 1] + 1, d[i + W] + 1, d[i + W + 1] + 1);
      out[y * w + x] = d[i];
    }
  }
  return out;
}

/** Orders boxes left to right, row by row. @created Claude (claude-opus-5-5) 2026-12-11 */
function readingOrder(boxes) {
  const rows = [];
  for (const box of [...boxes].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)) {
    const row = rows.at(-1);
    if (row && box.y + box.h / 2 < row[0].y + row[0].h) row.push(box);
    else rows.push([box]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}

/** Boxes { x, y, w, h } around each shape in the image. @created Claude (claude-opus-5-5) 2026-12-11 */
export function detectBoxes({ px, width, height }, background) {
  const mask = shapeMask(px, width * height, background);
  const depth = edgeDistance(mask, width, height);
  const minSize = Math.max(8, MIN_SIZE * Math.max(width, height));
  const shapes = labelRegions(mask, width, height).regions.filter(
    (r) => Math.max(r.right - r.left, r.bottom - r.top) >= minSize && r.pixels.some((i) => depth[i] > MIN_THICKNESS),
  );
  const inside = (a, b) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
  const outermost = shapes.filter((a) => !shapes.some((b) => a !== b && inside(a, b)));
  return readingOrder(
    outermost.map((r) => {
      const x = Math.max(0, r.left - BOX_PADDING);
      const y = Math.max(0, r.top - BOX_PADDING);
      return { x, y, w: Math.min(width, r.right + BOX_PADDING) - x, h: Math.min(height, r.bottom + BOX_PADDING) - y };
    }),
  );
}

/** Copies a box out of the image. @created Claude (claude-opus-5-5) 2026-12-11 */
function crop({ px, width, height }, box) {
  const x0 = Math.max(0, Math.round(box.x));
  const y0 = Math.max(0, Math.round(box.y));
  const w = Math.min(width, Math.round(box.x + box.w)) - x0;
  const h = Math.min(height, Math.round(box.y + box.h)) - y0;
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = ((y0 + y) * width + x0) * 4;
    out.set(px.subarray(from, from + w * 4), y * w * 4);
  }
  return { px: out, w, h };
}

/**
 * The background inside a box: the image's background when the box border shows some of it, otherwise the
 * border's own main colour (a shape sitting on a coloured panel).
 * @created Claude (claude-opus-5-5) 2026-12-11
 */
function localBackground(px, w, h, background) {
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  const matching = border.filter((i) => distance(px, i, background) <= SHAPE_DIST).length;
  return matching >= border.length * 0.1 ? background : dominantColor(px, border);
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function toHex([r, g, b, a]) {
  const k = a ? 255 / a : 0;
  return `#${[r, g, b].map((v) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, '0')).join('')}`;
}

/** Averages each value with its neighbours in a 3x3 area, weighted to the middle. @created Claude (claude-opus-5-5) 2026-12-11 */
function smooth(field, w, h) {
  const pass = (from, step, length) =>
    from.map((v, i) => {
      const at = ((i / step) | 0) % length;
      return (2 * v + (at ? from[i - step] : 0) + (at < length - 1 ? from[i + step] : 0)) / 4;
    });
  return pass(pass(field, 1, w), w, h);
}

/**
 * How much of each pixel one region covers (0-1), read from how far its colour sits between the
 * background and the shape. The half-covered line is the true edge at sub-pixel accuracy.
 * @created Claude (claude-opus-5-5) 2026-12-11
 */
function coverageField(px, w, h, label, labels, depth, background, color) {
  const toShape = color.map((v, c) => v - background[c]);
  const full2 = toShape.reduce((sum, v) => sum + v * v, 0);
  // Measuring along the background-to-shape line ignores noise in any other colour direction.
  const coverage = (i) => Math.max(0, Math.min(1, toShape.reduce((sum, v, c) => sum + v * (px[4 * i + c] - background[c]), 0) / full2));
  const field = new Float32Array(w * h);
  const isNear = (x, y) => {
    for (let ny = Math.max(0, y - 2); ny <= Math.min(h - 1, y + 2); ny++) {
      for (let nx = Math.max(0, x - 2); nx <= Math.min(w - 1, x + 2); nx++) {
        if (labels[ny * w + nx] === label) return true;
      }
    }
    return false;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (labels[i] === label && depth[i] > 2) field[i] = 1;
      else if (labels[i] === label || (!labels[i] && isNear(x, y))) field[i] = coverage(i);
    }
  }
  return full2 < LOW_CONTRAST ** 2 ? smooth(field, w, h) : field;
}

/** SVG markup for the shapes inside a box, or null when the box is empty. @created Claude (claude-opus-5-5) 2026-12-11 */
export function extractSvg(image, box, background) {
  const { px, w, h } = crop(image, box);
  const bg = localBackground(px, w, h, background);
  const mask = shapeMask(px, w * h, bg);
  const { labels, regions } = labelRegions(mask, w, h);
  const depth = edgeDistance(mask, w, h);
  const largest = regions.reduce((max, r) => Math.max(max, r.pixels.length), 0);
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const shapes = [];
  regions.forEach((region, n) => {
    // Specks far smaller than the main shape are image noise.
    if (region.pixels.length < Math.max(12, largest * 0.02)) return;
    const interior = region.pixels.filter((i) => depth[i] > 2);
    const color = dominantColor(px, interior.length > 10 ? interior : region.pixels);
    const field = coverageField(px, w, h, n + 1, labels, depth, bg, color);
    const d = outlineToPath(field, w, h, bounds);
    if (d) shapes.push({ d, fill: toHex(color) });
  });
  if (!shapes.length) return null;
  const left = Math.floor(bounds.left * 100) / 100;
  const top = Math.floor(bounds.top * 100) / 100;
  const width = Math.ceil((bounds.right - left) * 100) / 100;
  const height = Math.ceil((bounds.bottom - top) * 100) / 100;
  const paths = shapes.map((s) => `  <path fill="${s.fill}" fill-rule="evenodd" d="${s.d}"/>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${width} ${height}" width="${width}" height="${height}">\n${paths}\n</svg>\n`;
}
