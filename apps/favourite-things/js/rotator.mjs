// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// Steps through a set of items on a timer. No DOM code, so it can be tested on its own.

/**
 * Calls show(index) for each step, wrapping at count. With one item, start() does nothing.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function createRotator(count, show, {
  intervalMs = 5000,
  setTimer = (fn, ms) => setInterval(fn, ms),
  clearTimer = (id) => clearInterval(id),
} = {}) {
  let index = 0;
  let timer = null;
  const goTo = (next) => {
    index = next;
    show(index);
  };
  return {
    goTo,
    start() {
      if (timer !== null || count < 2) return;
      timer = setTimer(() => goTo((index + 1) % count), intervalMs);
    },
    stop() {
      if (timer === null) return;
      clearTimer(timer);
      timer = null;
    },
  };
}
