// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { renderViewer, resetViewer } from '../js/viewer.mjs';
import { STEP_MS } from '../js/rotator.mjs';
import { installFakeDom } from './fakeDom.mjs';

const item = (kind, id, title) => ({ kind, id, title, sub: '', img: '', note: '' });
const all = [item('movie', '1', 'Dune'), item('movie', '2', 'Heat'), item('song', 'track:aaaaaaaaaaaa', 'Time'), item('book', '/works/OL1W', 'Emma')];

/** Shows a list, ranked unless told otherwise, with its opening section on screen. @created Claude (claude-opus-5-6) — 2026-12-22 */
function show(items, { ranked = true, ...options } = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  const { scrollTo } = installFakeDom(options);
  const root = document.createElement('main');
  renderViewer(root, document.createElement('div'), { name: 'Sam', year: 2026, title: '', intro: '', ranked, items });
  const opening = root.querySelector('.spotlight');
  scrollTo(opening);
  const picks = opening.querySelectorAll('.spotlight-pick');
  return { root, scrollTo, opening, picks, focused: () => picks.map((pick) => (pick.classList.contains('is-on') ? 1 : 0)).join('') };
}

test('the opening shows the first item of every category with its singular category name', () => {
  const { opening, picks } = show(all);
  assert.deepEqual(picks.map((pick) => pick.querySelector('.spotlight-kind').textContent), ['Song', 'Movie', 'Book']);
  assert.deepEqual(picks.map((pick) => pick.querySelector('.spotlight-name').textContent), ['Time', 'Dune', 'Emma']);
  assert.equal(opening.querySelector('.spotlight-lead-title').textContent, 'The best of the best');
  assert.ok(picks.every((pick) => pick.querySelector('.progress')));
  resetViewer();
});

test('an unranked list opens with only its title, and still leads to every category', () => {
  const { root, opening, picks } = show(all, { ranked: false });
  assert.equal(opening.querySelector('.spotlight-highlights'), null);
  assert.equal(picks.length, 0);
  assert.ok(opening.querySelector('.spotlight-title'));
  assert.deepEqual(root.querySelectorAll('.section-bar').map((bar) => bar.textContent), ['Start', 'Songs', 'Movies', 'Books']);
  mock.timers.tick(STEP_MS);
  opening.querySelector('.see-more').click();
  assert.ok(root.querySelectorAll('.stage')[1].scrolledTo);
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
  assert.equal(features[1].querySelector('.spotlight-feature-kind').textContent, 'Movie');
  mock.timers.tick(STEP_MS);
  assert.equal(state(), '020');
  features[1].click();
  assert.ok(root.querySelectorAll('.stage')[2].scrolledTo);
  resetViewer();
});

test('songs show a Spotify player that may not autoplay, and other kinds stay links', () => {
  const { root } = show([item('song', 'track:aaaaaaaaaaaa', 'Time'), item('movie', '1', 'Dune')]);
  const [songs, movies] = root.querySelectorAll('.chapter');
  const player = songs.querySelector('iframe');
  assert.equal(player.src, 'https://open.spotify.com/embed/track/aaaaaaaaaaaa');
  assert.equal(player.title, 'Spotify player: Time');
  assert.equal(player.loading, 'lazy');
  assert.doesNotMatch(player.allow, /autoplay/);
  assert.equal(movies.querySelector('iframe'), null);
  assert.ok(movies.querySelector('.card').href);
  resetViewer();
});

const noted = [{ ...item('movie', '1', 'Dune'), sub: '2021', note: 'Sand' }, item('movie', '2', 'Heat'), { ...item('movie', '3', 'Ran'), note: 'a'.repeat(200) }];

/** Shows `noted` and finds the parts of its movies section. @created Claude (claude-opus-5-6) — 2026-12-23 */
function showNotes(options) {
  const { root, scrollTo } = show(noted, options);
  const chapter = root.querySelector('.chapter');
  const row = chapter.querySelector('.chapter-row');
  const notes = chapter.querySelectorAll('.chapter-note');
  return { chapter, row, notes, enter: () => scrollTo(chapter), cards: row.children, active: () => notes.findIndex((note) => note.classList.contains('is-active')) };
}

test('notes sit beside the cards and describe them', () => {
  const { chapter, row, notes, cards } = showNotes();
  assert.deepEqual(notes.map((note) => note.textContent), ['#1 Dune2021Sand', '#2 Heat', `#3 Ran${'a'.repeat(200)}`]);
  assert.doesNotMatch(row.textContent, /Sand/);
  assert.equal(cards[0].getAttribute('aria-describedby'), notes[0].querySelector('.chapter-note-text').id);
  assert.equal(cards[1].getAttribute('aria-describedby'), null);
  assert.ok(chapter.querySelector('.chapter-body').classList.contains('has-notes'));
  resetViewer();
  assert.equal(show(all).root.querySelector('.has-notes'), null);
  resetViewer();
});

test('pointing at a card shows its note without moving the row', () => {
  const { row, cards, active } = showNotes();
  cards[2].fire('pointerenter', { pointerType: 'mouse' });
  assert.equal(active(), 2);
  assert.equal(row.glides, undefined);
  resetViewer();
});

test('swiping the row on a phone shows the note of the middle card', () => {
  const { row, active } = showNotes({ phone: true });
  row.scrollLeft = 240;
  row.fire('scroll');
  assert.equal(active(), 1);
  assert.ok(row.classList.contains('is-swiped'));
  assert.equal(row.glides, undefined);
  resetViewer();
});

test('a first tap brings up the note and a second opens the link', () => {
  const { cards, active } = showNotes({ phone: true });
  let opened = 2;
  const tap = () => cards[1].click({ pointerType: 'touch', preventDefault: () => { opened -= 1; } });
  tap();
  assert.equal(active(), 1);
  tap();
  assert.equal(opened, 1);
  resetViewer();
});

test('the row gliding by itself is not taken for a swipe, however late its scroll events come', () => {
  const { row, active, enter } = showNotes({ phone: true });
  enter();
  mock.timers.tick(STEP_MS);
  assert.equal(active(), 1);
  assert.equal(row.glides, 1);
  mock.timers.tick(1600);
  row.fire('scroll');
  mock.timers.tick(150);
  assert.equal(row.classList.contains('is-swiped'), false);
  mock.timers.tick(STEP_MS);
  assert.equal(active(), 2);
  // The visitor catches this glide and pulls the row back.
  row.scrollLeft = 0;
  row.fire('scroll');
  mock.timers.tick(150);
  assert.equal(active(), 0);
  assert.ok(row.classList.contains('is-swiped'));
  resetViewer();
});
