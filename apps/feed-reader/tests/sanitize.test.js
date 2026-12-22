// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeHtml } from '../js/sanitize.js';
import { renderMarkdown } from '../js/markdown.js';

test('sanitizeHtml drops scripts, event handlers and javascript: links', () => {
  const out = sanitizeHtml('<p onclick="x()">Hi<script>alert(1)</script></p><img src="https://a.b/c.gif" onerror="alert(1)"><a href="javascript:alert(1)">bad</a>');
  assert.doesNotMatch(out, /script|onerror|onclick|javascript:|alert/);
  assert.match(out, /<p>Hi<\/p>/);
  assert.match(out, /<img src="https:\/\/a\.b\/c\.gif"/);
  assert.match(out, /bad/);
});

test('sanitizeHtml keeps allowed formatting and safe links that open in a new tab', () => {
  const out = sanitizeHtml('<h2>T</h2><ul><li><em>a</em> <strong>b</strong></li></ul><blockquote>q</blockquote><br><a href="https://x.com/a?b=1&amp;c=2" style="color:red">link</a>');
  assert.equal(out, '<h2>T</h2><ul><li><em>a</em> <strong>b</strong></li></ul><blockquote>q</blockquote><br><a href="https://x.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">link</a>');
});

test('sanitizeHtml unwraps unknown tags, escapes stray text and drops http images', () => {
  const out = sanitizeHtml('<div><span>x &lt; y</span></div><img src="http://insecure/i.png"><iframe src="https://evil"></iframe>after');
  assert.equal(out, 'x &lt; yafter');
});

test('sanitizeHtml closes tags left open by a truncated feed', () => {
  assert.equal(sanitizeHtml('<p><strong>cut off'), '<p><strong>cut off</strong></p>');
});

test('renderMarkdown renders headings, bullets, bold and https links, escaping everything else', () => {
  const html = renderMarkdown('## Industry news\n- **Big** story <b>x</b> [VGC](https://vgc/a) [bad](javascript:alert(1))\n- Two');
  assert.equal(html, '<h3>Industry news</h3><ul><li><strong>Big</strong> story &lt;b&gt;x&lt;/b&gt; <a href="https://vgc/a" target="_blank" rel="noopener noreferrer">VGC</a> bad</li><li>Two</li></ul>');
});
