// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// Drag and drop for a row of equal-width cards. A mouse can drag by the artwork or the grip.
// Touch drags by the grip only, so swiping a card still scrolls its row.

const START_PX = 6;
const EDGE_PX = 60;
const EDGE_PX_PER_MS = 0.7;
const MAX_FRAME_MS = 50;

/** @created Claude (claude-opus-5-6) — 2026-12-22 */
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** Makes a card draggable within its row; `onEnd` gets how many places it moved (0 when cancelled) and must redraw the row. @created Claude (claude-opus-5-6) — 2026-12-22 */
export function enableDrag(card, onEnd) {
  let drag = null;

  const begin = () => {
    const row = card.parentElement;
    const cards = [...row.querySelectorAll('.card-edit')];
    const index = cards.indexOf(card);
    row.classList.add('is-sorting');
    card.classList.add('is-dragging');
    const step = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 1;
    Object.assign(drag, { row, cards, index, step, startScroll: row.scrollLeft, to: index });
    drag.frame = requestAnimationFrame(scrollAtEdges);
  };

  /** Puts the card under the pointer and opens a gap where it would land. @created Claude (claude-opus-5-6) — 2026-12-22 */
  const place = () => {
    const { row, cards, index, step, startScroll } = drag;
    const moved = clamp(drag.x - drag.startX + row.scrollLeft - startScroll, -index * step, (cards.length - 1 - index) * step);
    drag.to = index + Math.round(moved / step);
    cards.forEach((other, i) => {
      let shift = 0;
      if (other === card) shift = moved;
      else if (i > index && i <= drag.to) shift = -step;
      else if (i < index && i >= drag.to) shift = step;
      other.style.transform = shift ? `translateX(${shift}px)` : '';
    });
  };

  /** Scrolls the row while the pointer is held near either end. @created Claude (claude-opus-5-6) — 2026-12-22 */
  const scrollAtEdges = (now) => {
    const elapsed = Math.min(now - (drag.lastFrame ?? now), MAX_FRAME_MS);
    drag.lastFrame = now;
    const box = drag.row.getBoundingClientRect();
    const direction = drag.x < box.left + EDGE_PX ? -1 : drag.x > box.right - EDGE_PX ? 1 : 0;
    if (direction) {
      drag.row.scrollLeft += direction * elapsed * EDGE_PX_PER_MS;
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
    drag = { pointerId: event.pointerId, startX: event.clientX, x: event.clientX };
    card.setPointerCapture(event.pointerId);
    document.addEventListener('keydown', onKey);
  });
  card.addEventListener('pointermove', (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    if (!drag.row) {
      if (Math.abs(drag.x - drag.startX) < START_PX) return;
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
