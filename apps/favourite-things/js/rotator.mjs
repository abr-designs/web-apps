// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// Steps through a set of items on a timer. No DOM code, so it can be tested on its own.

/** How long each item stays, in milliseconds. */
export const STEP_MS = 5000;

/** Gives an item long enough on screen to read its note. @created Claude (claude-opus-5-6) — 2026-12-23 */
export function readingTime(item) {
  return Math.max(STEP_MS, 2000 + (item.note || '').length * 60);
}

/**
 * Calls show(index) for each step, wrapping at count. With one item, start() does nothing.
 * stop() keeps the time the current item has left, and goTo() gives an item its full time, msFor(index).
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function createRotator(count, show, {
  intervalMs = STEP_MS,
  msFor = () => intervalMs,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  now = () => performance.now(),
} = {}) {
  let index = 0;
  let timer = null;
  let left = msFor(0);
  let startedAt = 0;
  const run = () => {
    startedAt = now();
    timer = setTimer(() => goTo((index + 1) % count), left);
  };
  const goTo = (next) => {
    const running = timer !== null;
    if (running) clearTimer(timer);
    index = next;
    left = msFor(index);
    show(index);
    if (running) run();
  };
  return {
    goTo,
    start() {
      if (timer !== null || count < 2) return;
      run();
    },
    stop() {
      if (timer === null) return;
      clearTimer(timer);
      timer = null;
      left = Math.max(0, left - (now() - startedAt));
    },
  };
}
