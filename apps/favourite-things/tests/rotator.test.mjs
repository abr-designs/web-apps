// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRotator } from '../js/rotator.mjs';

/** Builds a rotator on fake timers; tick() fires every running timer once. @created Claude (claude-opus-5-6) — 2026-12-22 */
function setup(count) {
  const shown = [];
  const timers = new Map();
  const waits = [];
  const clock = { now: 0 };
  let id = 0;
  const rotator = createRotator(count, (i) => shown.push(i), {
    intervalMs: 5000,
    now: () => clock.now,
    setTimer: (fn, ms) => { timers.set(++id, fn); waits.push(ms); return id; },
    clearTimer: (key) => timers.delete(key),
  });
  return { rotator, shown, timers, waits, clock, tick: () => [...timers.values()].forEach((fn) => fn()) };
}

test('advances and wraps', () => {
  const { rotator, shown, tick } = setup(2);
  rotator.goTo(0);
  rotator.start();
  tick();
  tick();
  assert.deepEqual(shown, [0, 1, 0]);
});

test('starting twice keeps one timer and stopping clears it', () => {
  const { rotator, timers } = setup(3);
  rotator.start();
  rotator.start();
  assert.equal(timers.size, 1);
  rotator.stop();
  assert.equal(timers.size, 0);
});

test('a single item never starts a timer', () => {
  const { rotator, timers } = setup(1);
  rotator.start();
  assert.equal(timers.size, 0);
});

test('rotation continues from the item picked with goTo', () => {
  const { rotator, shown, tick } = setup(4);
  rotator.goTo(2);
  rotator.start();
  tick();
  assert.deepEqual(shown, [2, 3]);
});

test('stopping keeps the time left, and picking an item starts its time again', () => {
  const { rotator, waits, clock, timers } = setup(3);
  rotator.start();
  clock.now = 2000;
  rotator.stop();
  clock.now = 60000;
  rotator.start();
  assert.deepEqual(waits, [5000, 3000]);
  rotator.goTo(1);
  assert.deepEqual(waits, [5000, 3000, 5000]);
  assert.equal(timers.size, 1);
});

test('each item stays for its own time', () => {
  const waits = [];
  let fire;
  const rotator = createRotator(2, () => {}, { msFor: (i) => [5000, 9000][i], now: () => 0, setTimer: (fn, ms) => { fire = fn; waits.push(ms); return 1; }, clearTimer: () => {} });
  rotator.start();
  fire();
  fire();
  assert.deepEqual(waits, [5000, 9000, 5000]);
});
