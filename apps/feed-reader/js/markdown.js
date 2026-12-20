// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Minimal Markdown for digests: headings, bullet lists, bold and http(s) links. Everything else is escaped.

import { escapeHtml } from './sanitize.js';

/** Renders bold and http(s) links, escaping everything else. @created Claude (claude-opus-5-5), 2026-12-17 */
export function inline(text) {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, (match, label, url) =>
      /^https?:\/\//i.test(url) ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>` : label,
    );
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function renderMarkdown(markdown) {
  const html = [];
  let inList = false;
  for (const raw of (markdown ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    const bullet = line.match(/^[-*]\s+(.*)$/);
    if (!bullet && inList) {
      html.push('</ul>');
      inList = false;
    }
    if (!line) continue;
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) html.push(`<h${heading[1].length + 1}>${inline(heading[2])}</h${heading[1].length + 1}>`);
    else if (bullet) {
      if (!inList) html.push('<ul>');
      inList = true;
      html.push(`<li>${inline(bullet[1])}</li>`);
    } else html.push(`<p>${inline(line)}</p>`);
  }
  if (inList) html.push('</ul>');
  return html.join('');
}
