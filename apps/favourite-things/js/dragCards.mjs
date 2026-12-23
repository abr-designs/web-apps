// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// Drag and drop for a row of equal-width cards, or a list of equal-height ones. A mouse can drag by the
// artwork or the grip. Touch drags by the grip only, so swiping a card still scrolls its row or the page.

const START_PX = 6;
const EDGE_PX = 60;
const EDGE_PX_PER_MS = 0.7;
const MAX_FRAME_MS = 50;
// The top bar covers this much of the page, so a list scrolls up from below it.
const TOPBAR_PX = 64;

const ACROSS = { point: 'clientX', offset: 'offsetLeft', scroll: 'scrollLeft', translate: 'translateX' };
const DOWN = { point: 'clientY', offset: 'offsetTop', scroll: 'scrollTop', translate: 'translateY' };

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** Makes a card draggable within its row, or within its list when `vertical`; `onEnd` gets how many places it moved (0 when cancelled) and must redraw the row. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function enableDrag(card, onEnd, { vertical = false } = {}) {
  const axis = vertical ? DOWN : ACROSS;
  let drag = null;

  const begin = () => {
    const row = card.parentElement;
    const cards = [...row.querySelectorAll('.card-edit')];
    const index = cards.indexOf(card);
    row.classList.add('is-sorting');
    card.classList.add('is-dragging');
    const step = cards.length > 1 ? cards[1][axis.offset] - cards[0][axis.offset] : 1;
    // A list has no scrollbar of its own, so the page scrolls instead.
    const scroller = vertical ? document.scrollingElement : row;
    Object.assign(drag, { row, cards, index, step, scroller, startScroll: scroller[axis.scroll], to: index });
    drag.frame = requestAnimationFrame(scrollAtEdges);
  };

  /** Puts the card under the pointer and opens a gap where it would land. @created Claude (claude-opus-5-6) — 2026-12-22 */
  const place = () => {
    const { scroller, cards, index, step, startScroll } = drag;
    const [min, max] = [-index * step, (cards.length - 1 - index) * step];
    const moved = clamp(drag.at - drag.startAt + scroller[axis.scroll] - startScroll, min, max);
    drag.atEnd = { [-1]: moved === min, 1: moved === max };
    drag.to = index + Math.round(moved / step);
    cards.forEach((other, i) => {
      let shift = 0;
      if (other === card) shift = moved;
      else if (i > index && i <= drag.to) shift = -step;
      else if (i < index && i >= drag.to) shift = step;
      other.style.transform = shift ? `${axis.translate}(${shift}px)` : '';
    });
  };

  /** Where the pointer starts scrolling: the ends of the row, or of the visible page for a list. @created Claude (claude-opus-5-6) — 2026-12-23 */
  const scrollEdges = () => {
    if (vertical) return [TOPBAR_PX, window.innerHeight];
    const box = drag.row.getBoundingClientRect();
    return [box.left, box.right];
  };

  /** Scrolls the row or page while the pointer is held near either end. @created Claude (claude-opus-5-6) — 2026-12-22 */
  const scrollAtEdges = (now) => {
    const elapsed = Math.min(now - (drag.lastFrame ?? now), MAX_FRAME_MS);
    drag.lastFrame = now;
    const [start, finish] = scrollEdges();
    const direction = drag.at < start + EDGE_PX ? -1 : drag.at > finish - EDGE_PX ? 1 : 0;
    // The page goes on past the list, so it stops scrolling once the card is at that end.
    if (direction && !(vertical && drag.atEnd[direction])) {
      drag.scroller[axis.scroll] += direction * elapsed * EDGE_PX_PER_MS;
      place();
    }
    drag.frame = requestAnimationFrame(scrollAtEdges);
  };

  const end = (dropped) => {
    if (!drag) return;
    const { row, index, to, frame } = drag;
    drag = null;
    document.removeEventListener('keydown', onKey);
    if (!row) return;
    cancelAnimationFrame(frame);
    // The row is redrawn instead of tidied, because scroll snapping would follow a card sliding back.
    onEnd(dropped ? to - index : 0);
  };
  const onKey = (event) => { if (event.key === 'Escape') end(false); };

  card.addEventListener('pointerdown', (event) => {
    const byMouse = event.pointerType === 'mouse' && event.target.closest('.art');
    if (drag || event.button !== 0 || !(byMouse || event.target.closest('.drag-grip'))) return;
    drag = { pointerId: event.pointerId, startAt: event[axis.point], at: event[axis.point] };
    card.setPointerCapture(event.pointerId);
    document.addEventListener('keydown', onKey);
  });
  card.addEventListener('pointermove', (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    drag.at = event[axis.point];
    if (!drag.row) {
      if (Math.abs(drag.at - drag.startAt) < START_PX) return;
      begin();
    }
    place();
  });
  const finish = (dropped) => (event) => { if (drag?.pointerId === event.pointerId) end(dropped); };
  card.addEventListener('pointerup', finish(true));
  card.addEventListener('pointercancel', finish(false));
  card.addEventListener('lostpointercapture', finish(false));
  // The browser's own image dragging would cancel the pointer.
  card.addEventListener('dragstart', (event) => event.preventDefault());
}
