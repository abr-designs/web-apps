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
  return { opening, picks, focused: () => picks.map((pick) => (pick.classList.contains('is-on') ? 1 : 0)).join('') };
}

test('the opening shows the first item of every category with its category name', () => {
  const { opening, picks } = show(all);
  assert.deepEqual(picks.map((pick) => pick.querySelector('.spotlight-kind').textContent), ['Songs', 'Movies', 'Books']);
  assert.deepEqual(picks.map((pick) => pick.querySelector('.spotlight-name').textContent), ['Time', 'Dune', 'Emma']);
  assert.ok(opening.querySelector('.progress'));
  resetViewer();
});

test('focus moves along the row and the progress bar starts again each time', () => {
  const { opening, focused } = show(all);
  assert.equal(focused(), '100');
  assert.ok(opening.classList.contains('is-running'));
  const fill = opening.querySelector('.progress-fill');
  mock.timers.tick(STEP_MS);
  assert.equal(focused(), '010');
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
