// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRotator } from '../js/rotator.mjs';

/** Builds a rotator on fake timers; tick() fires every running timer once. @created Claude (claude-opus-5-6) — 2026-12-22 */
function setup(count) {
  const shown = [];
  const timers = new Map();
  let id = 0;
  const rotator = createRotator(count, (i) => shown.push(i), {
    setTimer: (fn) => { timers.set(++id, fn); return id; },
    clearTimer: (key) => timers.delete(key),
  });
  return { rotator, shown, timers, tick: () => [...timers.values()].forEach((fn) => fn()) };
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
