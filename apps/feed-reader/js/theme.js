// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Runs before the stylesheet paints: applies the saved theme, else the OS preference.
(function applyTheme() {
  const saved = localStorage.getItem('feedReader.theme');
  const dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
