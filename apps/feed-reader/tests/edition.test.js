// Created by Claude (claude-opus-5-5)
// Date: 2026-12-20

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editionSummary, parseEdition, renderEdition } from '../js/edition.js';

const FULL = `Big picture.

## Lead story
### Main **news**
![](https://img.com/a.jpg)
What happened. [A](https://a.com/1)

## Releases
### Second
Out now. [B](https://b.com/2)

## In brief
- Small thing [C](https://c.com/3)`;
const digest = (markdown) => ({ created: '2026-12-20T12:00:00Z', itemIds: [1, 2], markdown });

test('parseEdition splits intro, sections, stories and briefs', () => {
  const { intro, sections } = parseEdition(FULL);
  assert.equal(intro.trim(), 'Big picture.');
  assert.deepEqual(sections.map((s) => [s.title, s.stories.length]), [['Lead story', 1], ['Releases', 1], ['In brief', 0]]);
  assert.equal(sections[0].stories[0].image, 'https://img.com/a.jpg');
  assert.equal(sections[1].stories[0].image, null);
  assert.equal(sections[2].rest.trim(), '- Small thing [C](https://c.com/3)');
});

test('renderEdition builds the masthead, lead, sections and briefs', () => {
  const html = renderEdition(digest(FULL));
  assert.match(html, /2 items covered/);
  assert.match(html, /<section class="lead"><div class="stories single"><article class="story"><figure><img src="https:\/\/img\.com\/a\.jpg"/);
  assert.match(html, /<h3>Main <strong>news<\/strong><\/h3><p>What happened\. <a href="https:\/\/a\.com\/1"/);
  assert.doesNotMatch(html, /<h2>Lead story/);
  assert.match(html, /<h2>In brief<\/h2><div class="briefs"><ul><li>Small thing/);
  assert.equal(html.match(/<img/g).length, 1);
});

test('an old bullet digest keeps its headings and bullets', () => {
  const html = renderEdition(digest('## Industry news\n- One [A](https://a.com/1)\n- Two'));
  assert.match(html, /<h2>Industry news<\/h2><div class="briefs"><ul><li>One .*<\/li><li>Two<\/li><\/ul>/);
  assert.deepEqual(editionSummary('## Industry news\n- One'), { headline: 'Catch-up digest', image: null });
});

test('a code fence around a pasted digest is ignored', () => {
  assert.equal(renderEdition(digest(`\`\`\`markdown\n${FULL}\n\`\`\``)), renderEdition(digest(FULL)));
});

test('digest text is escaped and only https images are shown', () => {
  const html = renderEdition(digest('<b>x</b>\n## <i>S</i>\n### <script>1</script>\n![](javascript:alert(1))\n![](http://x/a.jpg)\n![](https://x/a.jpg"onerror="alert(1))\nBody <img src=x>'));
  assert.doesNotMatch(html, /<script|<b>|<i>|<img src=x|src="javascript|src="http:|"onerror=/);
});

test('editionSummary uses the first headline as plain text and the first picture', () => {
  assert.deepEqual(editionSummary(FULL), { headline: 'Main news', image: 'https://img.com/a.jpg' });
});
