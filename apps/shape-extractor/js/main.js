// Created by Claude (claude-opus-5-5)
// Date: 2026-12-11

import { detectBoxes, extractSvg, findBackground, toPixels } from './extract.js';
import { makeZip } from './zip.js';

// Larger images are scaled down to this many pixels on their longer side before processing.
const MAX_SIDE = 3000;
const MIN_BOX = 8;

const $ = (id) => document.getElementById(id);
const stage = $('stage');

let picture = null; // { pixels, background, baseName }
let boxes = []; // { x, y, w, h, el } in picture pixels
let results = []; // { name, text, url }

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function setStatus(text) {
  $('status').textContent = text;
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
async function loadFile(file) {
  if (!['image/png', 'image/jpeg'].includes(file.type)) {
    setStatus('That file is not a PNG or JPG.');
    return;
  }
  const url = URL.createObjectURL(file);
  const source = new Image();
  source.src = url;
  try {
    await source.decode();
  } catch {
    URL.revokeObjectURL(url);
    setStatus('That image could not be opened.');
    return;
  }
  const image = $('image');
  URL.revokeObjectURL(image.src);
  image.src = url;
  const scale = Math.min(1, MAX_SIDE / Math.max(source.naturalWidth, source.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = toPixels(ctx.getImageData(0, 0, canvas.width, canvas.height));
  const background = findBackground(pixels);
  picture = { pixels, background, baseName: file.name.replace(/\.[^.]*$/, '') };

  clearResults();
  boxes.forEach((box) => box.el.remove());
  boxes = [];
  detectBoxes(pixels, background).forEach(addBox);
  $('drop').hidden = true;
  stage.hidden = false;
  $('add').hidden = false;
  updateProcess();
  setStatus(
    boxes.length
      ? `Found ${plural(boxes.length, 'shape')}. Drag corners to adjust, or drag on the image to add a box.`
      : 'No shapes found. Drag on the image to draw a box around one.',
  );
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function updateProcess() {
  $('process').hidden = boxes.length === 0;
  $('process').textContent = `Process ${plural(boxes.length, 'shape')}`;
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function placeBox(box) {
  const { width, height } = picture.pixels;
  box.el.style.left = `${(box.x / width) * 100}%`;
  box.el.style.top = `${(box.y / height) * 100}%`;
  box.el.style.width = `${(box.w / width) * 100}%`;
  box.el.style.height = `${(box.h / height) * 100}%`;
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function addBox({ x, y, w, h }) {
  const el = document.createElement('div');
  el.className = 'box';
  el.tabIndex = 0;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Shape box. Press Delete to remove.');
  el.innerHTML =
    '<button class="box__remove" type="button" aria-label="Remove box">×</button>' +
    ['nw', 'ne', 'sw', 'se'].map((c) => `<span class="handle" data-corner="${c}"></span>`).join('');
  const box = { x, y, w, h, el };
  el.querySelector('button').addEventListener('click', () => removeBox(box));
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Delete' || e.key === 'Backspace') removeBox(box);
  });
  boxes.push(box);
  stage.append(el);
  placeBox(box);
  updateProcess();
  return box;
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function removeBox(box) {
  boxes = boxes.filter((b) => b !== box);
  box.el.remove();
  updateProcess();
  markStale();
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function markStale() {
  if (results.length) setStatus('Boxes changed. Process again to update the SVGs.');
}

/** Pointer position in picture pixels, kept inside the picture. @created Claude (claude-opus-5-5) 2026-12-11 */
function pointerAt(e) {
  const rect = stage.getBoundingClientRect();
  const { width, height } = picture.pixels;
  return {
    x: clamp(((e.clientX - rect.left) / rect.width) * width, 0, width),
    y: clamp(((e.clientY - rect.top) / rect.height) * height, 0, height),
  };
}

/** Starts a drag: a corner resizes, a box moves, and the bare image draws a new box. @created Claude (claude-opus-5-5) 2026-12-11 */
function startDrag(e) {
  if (e.button !== 0 || e.target.closest('button')) return;
  const el = e.target.closest('.box');
  // A finger on the bare image scrolls the page; touch users add boxes with the button.
  if (!el && e.pointerType === 'touch') return;
  e.preventDefault();
  const { width, height } = picture.pixels;
  const from = pointerAt(e);
  const isNew = !el;
  const box = isNew ? addBox({ ...from, w: 0, h: 0 }) : boxes.find((b) => b.el === el);
  const start = { ...box };
  const corner = isNew ? 'se' : e.target.dataset.corner;
  box.el.focus({ preventScroll: true });
  stage.setPointerCapture(e.pointerId);

  const resize = (dx, dy) => {
    const west = corner.endsWith('w');
    const north = corner.startsWith('n');
    const fixedX = west ? start.x + start.w : start.x;
    const fixedY = north ? start.y + start.h : start.y;
    const x = clamp((west ? start.x : start.x + start.w) + dx, 0, width);
    const y = clamp((north ? start.y : start.y + start.h) + dy, 0, height);
    Object.assign(box, { x: Math.min(x, fixedX), y: Math.min(y, fixedY), w: Math.abs(x - fixedX), h: Math.abs(y - fixedY) });
  };
  const move = (ev) => {
    const at = pointerAt(ev);
    const dx = at.x - from.x;
    const dy = at.y - from.y;
    if (corner) resize(dx, dy);
    else Object.assign(box, { x: clamp(start.x + dx, 0, width - box.w), y: clamp(start.y + dy, 0, height - box.h) });
    placeBox(box);
    markStale();
  };
  const stop = () => {
    stage.removeEventListener('pointermove', move);
    stage.removeEventListener('pointerup', stop);
    stage.removeEventListener('pointercancel', stop);
    if (box.w >= MIN_BOX && box.h >= MIN_BOX) return;
    if (isNew) {
      removeBox(box);
    } else {
      Object.assign(box, { x: start.x, y: start.y, w: start.w, h: start.h });
      placeBox(box);
    }
  };
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', stop);
  stage.addEventListener('pointercancel', stop);
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function clearResults() {
  results.forEach((r) => URL.revokeObjectURL(r.url));
  results = [];
  $('cards').replaceChildren();
  $('count').textContent = 'SVGs';
  $('empty').hidden = false;
  $('download-all').hidden = true;
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function download(url, name) {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function processBoxes() {
  clearResults();
  for (const box of boxes) {
    const text = extractSvg(picture.pixels, box, picture.background);
    if (!text) continue;
    const name = `shape-${String(results.length + 1).padStart(2, '0')}.svg`;
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    results.push({ name, text, url });
    const card = document.createElement('li');
    card.className = 'card';
    card.innerHTML = `<img src="${url}" alt="Preview of ${name}"><span>${name}</span><button class="btn btn--accent" type="button" aria-label="Download ${name}">Download</button>`;
    card.querySelector('button').addEventListener('click', () => download(url, name));
    $('cards').append(card);
  }
  const empty = boxes.length - results.length;
  $('count').textContent = plural(results.length, 'SVG');
  $('empty').hidden = results.length > 0;
  $('download-all').hidden = results.length === 0;
  setStatus(`Made ${plural(results.length, 'SVG')}.${empty ? ` Found nothing in ${empty} of the boxes.` : ''}`);
}

$('file').addEventListener('change', (e) => {
  if (e.target.files[0]) loadFile(e.target.files[0]);
  e.target.value = '';
});

let dragDepth = 0;
const setDragging = (depth) => {
  dragDepth = depth;
  document.body.classList.toggle('dragging', depth > 0);
};
addEventListener('dragenter', () => setDragging(dragDepth + 1));
addEventListener('dragleave', () => setDragging(dragDepth - 1));
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  setDragging(0);
  if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
});

stage.addEventListener('pointerdown', startDrag);
$('process').addEventListener('click', processBoxes);
$('add').addEventListener('click', () => {
  const { width, height } = picture.pixels;
  addBox({ x: width * 0.4, y: height * 0.4, w: width * 0.2, h: height * 0.2 }).el.focus();
  markStale();
});
$('download-all').addEventListener('click', () => {
  const url = URL.createObjectURL(makeZip(results));
  download(url, `${picture.baseName}-shapes.zip`);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});
