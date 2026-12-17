// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Rebuilds feed HTML from an allow-list, so nothing outside it can reach the page.

const ALLOWED = new Set(['p', 'a', 'img', 'ul', 'ol', 'li', 'em', 'strong', 'blockquote', 'br', 'h2', 'h3', 'h4']);
const VOID = new Set(['br', 'img']);
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'noscript', 'object', 'template', 'svg', 'math', 'title', 'head']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const value = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) && value > 0 && value < 0x110000 ? String.fromCodePoint(value) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function readAttributes(source) {
  const attrs = {};
  for (const [, name, , dq, sq, bare] of source.matchAll(/([\w-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attrs[name.toLowerCase()] = decodeEntities(dq ?? sq ?? bare ?? '').trim();
  }
  return attrs;
}

function openTag(name, attrs) {
  if (name === 'a') {
    if (!/^https?:\/\//i.test(attrs.href ?? '')) return null;
    return `<a href="${escapeHtml(attrs.href)}" target="_blank" rel="noopener noreferrer">`;
  }
  if (name === 'img') {
    if (!/^https:\/\//i.test(attrs.src ?? '')) return null;
    return `<img src="${escapeHtml(attrs.src)}" alt="${escapeHtml(attrs.alt ?? '')}" loading="lazy" referrerpolicy="no-referrer">`;
  }
  return `<${name}>`;
}

/**
 * Returns HTML containing only allow-listed tags and safe attributes. Unknown tags are unwrapped,
 * dangerous ones dropped with their content, and every tag left open is closed.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export function sanitizeHtml(html) {
  const out = [];
  const stack = [];
  const pattern = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)|</g;
  let match;
  while ((match = pattern.exec(html ?? '')) !== null) {
    const [whole, closing, rawName, rawAttrs, text] = match;
    if (text !== undefined || whole === '<') {
      out.push(escapeHtml(decodeEntities(text ?? '<')));
      continue;
    }
    if (!rawName) continue;
    const name = rawName.toLowerCase();
    if (!closing && DROP_WITH_CONTENT.has(name)) {
      const end = html.toLowerCase().indexOf(`</${name}`, pattern.lastIndex);
      pattern.lastIndex = end === -1 ? html.length : html.indexOf('>', end) + 1 || html.length;
      continue;
    }
    if (!ALLOWED.has(name)) continue;
    if (closing) {
      const index = stack.map((entry) => entry.name).lastIndexOf(name);
      if (index === -1) continue;
      while (stack.length > index) {
        const entry = stack.pop();
        if (entry.emitted) out.push(`</${entry.name}>`);
      }
      continue;
    }
    const tag = openTag(name, readAttributes(rawAttrs));
    if (tag) out.push(tag);
    if (!VOID.has(name)) stack.push({ name, emitted: tag !== null });
  }
  while (stack.length > 0) {
    const entry = stack.pop();
    if (entry.emitted) out.push(`</${entry.name}>`);
  }
  return out.join('');
}
