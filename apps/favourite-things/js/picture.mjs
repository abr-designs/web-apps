// Created by Claude (claude-opus-5-6)
// Date: 2026-12-23

// Draws the square picture people send in chat apps: the first cover of each category fanned out like a hand
// of cards, with the list's title below.

import { headerTitle, imagesFor, spotlightItems } from './items.mjs';
import { EMBED_COLOURS, isTvmazeImage } from './embed.mjs';

const SIZE = 1080;
const MARGIN = 70;
const FAN_Y = 385;
const TEXT_TOP = 725;
const TEXT_BOTTOM = 1010;
const LOAD_TIMEOUT_MS = 15000;

/**
 * Downloads an image for drawing, or resolves null. It is fetched, not put in an <img>, because a canvas with an
 * image its site doesn't allow can't be saved. "reload" skips copies the page cached without that permission.
 * @created Claude (claude-opus-5-6) — 2026-12-23
 */
async function loadBitmap(url) {
  try {
    const response = await fetch(url, { cache: 'reload', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    return response.ok ? await createImageBitmap(await response.blob()) : null;
  } catch {
    return null;
  }
}

/** Picks the first item of each category with the first of its images that can be drawn, or null when none can. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function loadPictureCovers(list, load = loadBitmap) {
  return Promise.all(spotlightItems(list).map(async ({ item }) => {
    for (const src of imagesFor(item, { large: true })) {
      const image = await load(src);
      if (image) return { item, src, image };
    }
    return { item, src: '', image: null };
  }));
}

/** Lists places in the fan for a number of covers, from the front one outwards. 0 is the middle and whole steps are neighbours. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function fanPlaces(count) {
  const places = Array.from({ length: count }, (_, i) => i - (count - 1) / 2);
  return places.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
}

/** Splits text into lines no wider than `max`, breaking a word only when it is too wide by itself. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function wrapLines(text, max, widthOf) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const joined = line ? `${line} ${word}` : word;
    if (widthOf(joined) <= max) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const char of word) {
      if (line && widthOf(line + char) > max) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Wraps text at the largest size that fits in `maxLines`, or at the smallest size. @created Claude (claude-opus-5-6) — 2026-12-23 */
function fitText(ctx, text, { weight, sizes, maxLines, width }) {
  let fitted;
  for (const size of sizes) {
    const font = `${weight} ${size}px Outfit, system-ui, sans-serif`;
    ctx.font = font;
    fitted = { font, size, lines: wrapLines(text, width, (part) => ctx.measureText(part).width) };
    if (fitted.lines.length <= maxLines) break;
  }
  return fitted;
}

/** Draws fitted lines centred on x = `x`, starting at `top`. @created Claude (claude-opus-5-6) — 2026-12-23 */
function drawLines(ctx, { font, size, lines }, x, top, colour) {
  ctx.font = font;
  ctx.fillStyle = colour;
  lines.forEach((line, i) => ctx.fillText(line, x, top + size * 1.2 * (i + 0.5)));
}

/** Draws one cover, or a tile with the item's title, at its place in the fan. @created Claude (claude-opus-5-6) — 2026-12-23 */
function drawCover(ctx, { item, image }, place, count, colours) {
  const base = (count <= 2 ? 390 : 330) * (1 - 0.12 * Math.abs(place));
  const width = item.kind === 'song' ? base * 1.2 : base;
  const height = item.kind === 'song' ? width : width * 1.5;
  ctx.save();
  ctx.translate(SIZE / 2 + place * (count <= 2 ? 260 : 165), FAN_Y + place * place * 14);
  ctx.rotate((place * 7 * Math.PI) / 180);
  ctx.beginPath();
  ctx.roundRect(-width / 2, -height / 2, width, height, 18);
  // The ring that separates overlapping covers; the cover hides its inner half.
  ctx.strokeStyle = colours.surface;
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.fillStyle = colours.tile;
  ctx.fill();
  ctx.clip();
  if (image) {
    const scale = Math.max(width / image.width, height / image.height);
    ctx.drawImage(image, (-image.width * scale) / 2, (-image.height * scale) / 2, image.width * scale, image.height * scale);
  } else {
    const title = fitText(ctx, item.title || 'Untitled', { weight: 600, sizes: [40, 34, 28, 22], maxLines: 6, width: width - 48 });
    drawLines(ctx, title, 0, (-title.lines.length * title.size * 1.2) / 2, colours.text);
  }
  ctx.restore();
}

/** Draws the picture and returns it as a PNG. @created Claude (claude-opus-5-6) — 2026-12-23 */
export async function drawPicture(list, covers, colourName) {
  const colours = EMBED_COLOURS[colourName];
  const heading = headerTitle(list);
  // A canvas doesn't wait for web fonts. Offline, the system font is used.
  await Promise.all([400, 600, 700].map((weight) => document.fonts.load(`${weight} 40px Outfit`, heading + list.intro))).catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colours.surface;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const places = fanPlaces(covers.length);
  // Back to front, so the first category ends up on top.
  for (let i = covers.length - 1; i >= 0; i -= 1) drawCover(ctx, covers[i], places[i], covers.length, colours);

  const width = SIZE - 2 * MARGIN;
  const title = fitText(ctx, heading, { weight: 700, sizes: [68, 60, 52, 46, 40], maxLines: 2, width });
  const intro = list.intro ? fitText(ctx, list.intro, { weight: 400, sizes: [34, 30, 27], maxLines: 2, width }) : null;
  const titleHeight = title.lines.length * title.size * 1.2;
  const introHeight = intro ? 14 + intro.lines.length * intro.size * 1.2 : 0;
  const top = TEXT_TOP + Math.max(0, (TEXT_BOTTOM - TEXT_TOP - titleHeight - introHeight) / 2);
  drawLines(ctx, title, SIZE / 2, top, colours.text);
  if (intro) drawLines(ctx, intro, SIZE / 2, top + titleHeight + 14, colours.muted);

  // TVmaze's licence asks for this wherever its images are used.
  if (covers.some(({ src }) => isTvmazeImage(src))) {
    ctx.font = '400 20px Outfit, system-ui, sans-serif';
    ctx.fillStyle = colours.muted;
    ctx.fillText('Show image from TVmaze (tvmaze.com)', SIZE / 2, SIZE - 36);
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be saved'))), 'image/png');
  });
}
