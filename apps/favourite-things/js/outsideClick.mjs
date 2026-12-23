// Created by Claude (claude-opus-5-6)
// Date: 2026-12-22

// Lets a dialog close when the person clicks the page behind it.

/**
 * Runs a callback on a backdrop click only: the press and release both land outside the dialog box,
 * so clicks in its padding or a text selection that ends past the field don't count.
 * @created Claude (claude-opus-5-6) — 2026-12-22
 */
export function onOutsideClick(dialog, run) {
  const outside = (event) => {
    const box = dialog.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (event) => { pressedOutside = event.target === dialog && outside(event); });
  dialog.addEventListener('click', (event) => {
    if (pressedOutside && event.target === dialog && outside(event)) run();
    pressedOutside = false;
  });
}
