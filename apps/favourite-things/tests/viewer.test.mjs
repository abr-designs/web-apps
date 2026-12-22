// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { renderViewer, resetViewer } from '../js/viewer.mjs';
import { STEP_MS } from '../js/rotator.mjs';
import { installFakeDom } from './fakeDom.mjs';

const item = (kind, id, title) => ({ kind, id, title, sub: '', img: '', note: '' });
const all = [item('movie', '1', 'Dune'), item('movie', '2', 'Heat'), item('song', 'track:aaaaaaaaaaaa', 'Time'), item('book', '/works/OL1W', 'Emma')];

/** Shows a list with its opening section on screen. @created Claude (claude-opus-5-6) — 2026-12-22 */
function show(items, options) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  const { scrollTo } = installFakeDom(options);
  const root = document.createElement('main');
  renderViewer(root, document.createElement('div'), { name: 'Sam', year: 2026, title: '', intro: '', ranked: false, items });
  const opening = root.querySelector('.spotlight');
  scrollTo(opening);
  const picks = opening.querySelectorAll('.spotlight-pick');
  return { root, opening, picks, focused: () => picks.map((pick) => (pick.classList.contains('is-on') ? 1 : 0)).join('') };
}

test('the opening shows the first item of every category with its category name', () => {
  const { opening, picks } = show(all);
  assert.deepEqual(picks.map((pick) => pick.querySelector('.spotlight-kind').textContent), ['Songs', 'Movies', 'Books']);
  assert.deepEqual(picks.map((pick) => pick.querySelector('.spotlight-name').textContent), ['Time', 'Dune', 'Emma']);
  assert.equal(opening.querySelector('.spotlight-lead-title').textContent, 'The best of the best');
  assert.ok(picks.every((pick) => pick.querySelector('.progress')));
  resetViewer();
});

test('focus moves along the row and only the focused item has a filling bar', () => {
  const { opening, picks, focused } = show(all);
  const filling = () => picks.map((pick) => pick.querySelectorAll('.progress-fill').length).join('');
  assert.equal(focused(), '100');
  assert.ok(opening.classList.contains('is-running'));
  const fill = opening.querySelector('.progress-fill');
  mock.timers.tick(STEP_MS);
  assert.equal(focused(), '010');
  assert.equal(filling(), '010');
  mock.timers.tick(STEP_MS);
  mock.timers.tick(STEP_MS);
  assert.equal(filling(), '100');
  assert.notEqual(opening.querySelector('.progress-fill'), fill);
  resetViewer();
});

test('pointing at an item focuses and holds it', () => {
  const { opening, picks, focused } = show(all);
  picks[2].fire('pointerenter');
  mock.timers.tick(STEP_MS * 2);
  assert.equal(focused(), '001');
  assert.equal(opening.classList.contains('is-running'), false);
  picks[2].fire('pointerleave');
  mock.timers.tick(STEP_MS);
  assert.equal(focused(), '100');
  resetViewer();
});

test('one category has no progress bar, and reduced motion starts still', () => {
  assert.equal(show([all[0]]).opening.querySelector('.progress'), null);
  const { focused } = show(all, { reducedMotion: true });
  mock.timers.tick(STEP_MS);
  assert.equal(focused(), '100');
  resetViewer();
});

test('See more leads to the first category', () => {
  const { root, opening } = show(all);
  const button = opening.querySelector('.see-more');
  assert.equal(button.querySelector('.see-more-peek').textContent, 'Songs');
  button.click();
  assert.deepEqual(root.querySelectorAll('.stage').map((stage) => Boolean(stage.scrolledTo)), [false, true, false, false]);
  resetViewer();
});

test('section bars fill as their sections come into view, and lead to them', () => {
  const { root } = show(all);
  const stages = root.querySelectorAll('.stage');
  const bars = root.querySelectorAll('.section-bar');
  assert.deepEqual(bars.map((bar) => bar.textContent), ['The best of the best', 'Songs', 'Movies', 'Books']);
  // Scrolled a quarter of a screen down from the opening.
  stages.forEach((stage, i) => { stage.getBoundingClientRect = () => ({ top: i * 800 - 200, height: 800 }); });
  window.fire('scroll');
  assert.deepEqual(bars.map((bar) => bar.style['--seen']), [1, 0.25, 0, 0]);
  assert.deepEqual(bars.map((bar) => bar.getAttribute('aria-current')), ['true', 'false', 'false', 'false']);
  assert.ok(stages[0].classList.contains('is-current'));
  bars[2].click();
  assert.ok(stages[2].scrolledTo);
  resetViewer();
});

test('an item in the opening leads to its category', () => {
  const { root, picks } = show(all);
  picks[1].click();
  assert.deepEqual(root.querySelectorAll('.stage').map((stage) => Boolean(stage.scrolledTo)), [false, false, true, false]);
  resetViewer();
});

test('the large view follows the focused item and leads to its category', () => {
  const { root, opening } = show(all);
  const features = opening.querySelectorAll('.spotlight-feature');
  const state = () => features.map((feature) => (feature.classList.contains('is-on') ? 1 : 0) + feature.querySelectorAll('.progress-fill').length).join('');
  assert.equal(state(), '200');
  mock.timers.tick(STEP_MS);
  assert.equal(state(), '020');
  features[1].click();
  assert.ok(root.querySelectorAll('.stage')[2].scrolledTo);
  resetViewer();
});
