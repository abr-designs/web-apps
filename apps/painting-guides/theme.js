// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// Light and dark switch. Load it as a plain script in <head> so the saved theme applies before the page paints.
// With no saved choice the page follows the system setting. Any button with [data-theme-toggle] becomes the switch.

(() => {
  const KEY = "painting-guides-theme";
  const root = document.documentElement;
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch {}
  if (saved === "light" || saved === "dark") root.dataset.theme = saved;

  const isDark = () => root.dataset.theme ? root.dataset.theme === "dark" : media.matches;
  const sync = () => document.querySelectorAll("[data-theme-toggle]").forEach(b => b.setAttribute("aria-checked", String(isDark())));

  document.addEventListener("click", e => {
    if (!e.target.closest("[data-theme-toggle]")) return;
    const next = isDark() ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch {}
    sync();
  });
  media.addEventListener("change", sync);
  document.addEventListener("DOMContentLoaded", sync);
})();
