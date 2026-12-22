// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFeed, canonicalUrl } from '../src/parse.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('parses every 80 Level RSS item with its cover thumbnail', () => {
  const items = parseFeed(fixture('80lv.rss'));
  assert.equal(items.length, 10);
  const first = items[0];
  assert.equal(first.title, "Geoff Keighley Reportedly Asked Saber to Pay for KOTOR Remake's Game Awards Spot After Leak");
  assert.equal(first.url, 'https://80.lv/articles/geoff-keighley-reportedly-asked-saber-to-pay-for-kotor-remake-s-game-awards-spot-after-leak/');
  assert.equal(first.author, 'Joel Bennett');
  assert.equal(first.published, '2026-12-17T12:24:00.000Z');
  assert.deepEqual(first.media, ['https://cdn.80.lv/api/upload/post/42666/images/6b23bb9c24f61/cover_800x800.jpg']);
  assert.match(first.summaryHtml, /^<p>Star Wars: Knights of the Old Republic Remake/);
});

test('parses Atom entries with HTML content from CDATA', () => {
  const items = parseFeed(fixture('catlike.atom'));
  assert.equal(items.length, 71);
  assert.equal(items[0].title, 'Hex Map 5.8 Create Rivers Burst Job');
  assert.equal(items[0].url, 'https://catlikecoding.com/unity/hex-map/5-8/');
  assert.equal(items[0].guid, 'https://catlikecoding.com/unity/hex-map/5-8/#feed');
  assert.equal(items[0].published, '2026-11-25T00:00:00.000Z');
  assert.match(items[0].summaryHtml, /<img src="https:\/\/catlikecoding.com\/unity\/hex-map\/5-8\/tutorial-image.jpg"/);
});

test('parses YouTube entries with the video URL and thumbnail as media', () => {
  const items = parseFeed(fixture('youtube.atom'));
  assert.equal(items.length, 15);
  assert.equal(items[0].title, '2002 GDC Choice Awards');
  assert.equal(items[0].url, 'https://www.youtube.com/watch?v=d9OP7vnhbMM');
  assert.equal(items[0].published, '2026-12-14T20:00:04.000Z');
  assert.ok(items[0].media.includes('https://www.youtube.com/watch?v=d9OP7vnhbMM'));
  assert.ok(items[0].media.includes('https://i1.ytimg.com/vi/d9OP7vnhbMM/hqdefault.jpg'));
  assert.match(items[0].summaryHtml, /Civic Auditorium/);
});

test('prefers content:encoded over description and decodes entities', () => {
  const xml = `<rss><channel><item><title>A &amp; B &#8217;s</title><link>https://x.com/a</link>
    <description>short</description><content:encoded><![CDATA[<p>long body</p>]]></content:encoded></item></channel></rss>`;
  const [item] = parseFeed(xml);
  assert.equal(item.title, 'A & B ’s');
  assert.equal(item.summaryHtml, '<p>long body</p>');
  assert.equal(item.guid, 'https://x.com/a');
});

test('drops the trailing source name that Google News adds to titles', () => {
  const xml = `<rss><channel>
    <item><title>Sequel - part two announced - Video Games Chronicle</title><link>https://news.google.com/rss/articles/a</link>
      <source url="https://www.videogameschronicle.com">Video Games Chronicle</source></item>
    <item><title>Remaster - out now</title><link>https://news.google.com/rss/articles/b</link>
      <source url="https://www.videogameschronicle.com">Video Games Chronicle</source></item>
    <item><title>Patch notes - Video Games Chronicle</title><link>https://x.com/c</link></item>
  </channel></rss>`;
  const [named, unnamed, sourceless] = parseFeed(xml);
  assert.equal(named.title, 'Sequel - part two announced');
  assert.equal(unnamed.title, 'Remaster - out now');
  assert.equal(sourceless.title, 'Patch notes - Video Games Chronicle');
});

test('leaves an out-of-range numeric entity as written', () => {
  const [item] = parseFeed('<rss><channel><item><title>Big &#99999999; and &#xFFFFFFFF;</title><link>https://x.com/a</link></item></channel></rss>');
  assert.equal(item.title, 'Big &#99999999; and &#xFFFFFFFF;');
});

test('keeps only absolute http(s) item links', () => {
  const xml = `<rss><channel>
    <item><title>Script</title><link>javascript:alert(1)</link><guid>g1</guid></item>
    <item><title>Relative</title><link>/news/2</link><guid>g2</guid></item>
    <item><title>Fine</title><link> https://x.com/3 </link></item>
  </channel></rss>`;
  assert.deepEqual(parseFeed(xml).map((i) => i.url), ['', '', 'https://x.com/3']);
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>e1</id><title>A</title><link href="data:text/html,hi"/></entry></feed>';
  assert.equal(parseFeed(atom)[0].url, '');
});

test('rejects documents that are not feeds', () => {
  assert.throws(() => parseFeed('<html><body>Blocked</body></html>'), { message: 'not a feed' });
});

test('canonicalUrl ignores scheme, www, trailing slash, fragment and utm params', () => {
  assert.equal(
    canonicalUrl('https://www.80.lv/articles/x/?utm_source=a&id=2#top'),
    canonicalUrl('http://80.lv/articles/x?id=2'),
  );
  assert.equal(canonicalUrl('http://WWW.Example.com/A/'), 'https://example.com/A');
  assert.notEqual(canonicalUrl('https://example.com/a?id=1'), canonicalUrl('https://example.com/a?id=2'));
});
