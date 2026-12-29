// Created by Claude (claude-opus-5-6)
// Date: 2026-12-29
//
// The Embed pop-up: pick what viewers can do and the colours, see the widget, and copy its link.

import { embedUrl } from "./embed.js";

const dialog = document.getElementById("embed-dialog");
const form = dialog.querySelector("form");
const preview = document.getElementById("embed-preview");
const link = document.getElementById("embed-link");
const copyButton = document.getElementById("embed-copy");
const statusEl = document.getElementById("embed-status");
let update = () => {};

/** Opens the pop-up for the current reels. @created Claude (claude-opus-5-6) 2026-12-29 */
export function openEmbedDialog(appUrl, reels, state) {
  const unrolled = reels.filter((r) => state.active[r.id] && !state.result[r.id]).map((r) => r.label);
  update = () => {
    const readOnly = form.elements.viewers.value === "look";
    const blocked = readOnly && unrolled.length > 0;
    link.value = blocked ? "" : embedUrl(appUrl, reels.map((r) => r.id), state, { colours: form.elements.colours.value, readOnly });
    copyButton.disabled = blocked;
    statusEl.textContent = blocked ? `Read-only needs a result in every reel. Spin first to fill: ${unrolled.join(", ")}.` : "";
    preview.replaceChildren();
    if (blocked) return;
    // A new frame each time, because changing its address would add to the browser's Back history.
    const frame = document.createElement("iframe");
    frame.title = "Widget preview";
    frame.src = link.value;
    preview.append(frame);
  };
  update();
  dialog.showModal();
}

form.addEventListener("change", () => update());
dialog.addEventListener("close", () => preview.replaceChildren());
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) dialog.close();
});
copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(link.value);
    statusEl.textContent = "Link copied.";
  } catch {
    link.select();
    statusEl.textContent = "Couldn't copy it for you. It is selected, so you can copy it yourself.";
  }
});
