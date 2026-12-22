// Created by Claude (claude-opus-5-5)
// Date: 2026-12-20

// Builds a digest from stored items with fixed rules and no AI, in the same Markdown shape Claude writes.

import { itemImage } from './digest-images.js';
import { decodeEntities } from './parse.js';

const SUMMARY_CHARS = 300;
const STORIES_PER_SECTION = 8;
const MERGE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
const MERGE_MIN_WORDS = 3;
const MERGE_MIN_SCORE = 0.33;

const SECTIONS = ['Industry news', 'Unity and tech', 'Art and demos', 'Releases', 'Other'];

// Checked in order against the headline; the first match wins.
const KEYWORDS = [
  ['Industry news', /^(report|opinion|obituary):|\b(layoffs?|lay(s|ing)? off|laid off|unions?|unioni[sz]es?|ceo|acquires?|acquisition|merges?|merger|bankruptcy|insolvency|shut(s|ting)? down|shutdown|closes|closure|sales|sold|su(es|ing)|lawsuit|billion|million|hires|retires|staff|forecast)\b/i],
  ['Unity and tech', /\b(unity(?! of)|unreal|godot|gamemaker|shaders?|burst|engine|anti-cheat(ing)?|sdk|dev tools?|ambient occlusion)\b/i],
  ['Releases', /\b(trailer|release date|out now|launches|demo|nintendo direct|gameplay|switch online|remake|dlc|sequel|beta|patch|content update)\b/i],
];

// Where a source's stories go when no keyword matches.
const SOURCES = [
  ['Art and demos', /80 ?level|80\.lv/i],
  ['Unity and tech', /catlike ?coding|\bgdc\b/i],
  ['Releases', /itch\.io/i],
  ['Industry news', /game ?developer/i],
];

const GUIDE = /\b(walkthrough|guide|locations?|mission list|endings explained|easter eggs?|secret missions?|how to (find|open|get|unlock|beat|defeat))\b/i;

const STOP_WORDS = new Set('a about after all an and are as at be been but by can first for from game games get gets getting has have he her his how in into is it its just more most new no not of off on one opinion or our out over own report reportedly say says she so than that the their them there they this to up us video was we were what when where which who why will with you your'.split(' '));

const isGuideSource = (item) => !/^(Art and demos|Unity and tech)$/.test(sourceSection(item));

function matchSection(rules, text) {
  return rules.find(([, pattern]) => pattern.test(text))?.[0];
}

function sourceSection(item) {
  return matchSection(SOURCES, `${item.feedTitle ?? ''} ${item.url}`) ?? 'Other';
}

// Feed text stays plain text: one line, no links, images, bold, or leading heading, bullet and code marks.
function plain(text) {
  return text.replace(/\s+/g, ' ').replace(/\]\(/g, '] (').replace(/\*\*/g, '').replace(/^[\s#*>`-]+/, '').trim();
}

function headline(item) {
  if (!/^https?:\/\/\S+$/.test(item.title)) return plain(item.title);
  const url = new URL(item.title);
  const words = url.pathname.split('/').filter(Boolean).at(-1)?.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').trim();
  return words ? plain(words[0].toUpperCase() + words.slice(1)) : url.hostname;
}

function summary(item) {
  let text = decodeEntities((item.summaryHtml ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  text = text.replace(/\(Feed generated with FetchRSS\s*\)/i, '').replace(/^\d+[a-z]+ ago - /i, '').trim();
  // Google News summaries are the title followed by the site's name.
  if (text.toLowerCase().startsWith(item.title.toLowerCase()) && text.length - item.title.length < 40) return '';
  text = plain(text);
  if (text.length <= SUMMARY_CHARS) return text;
  const cut = text.slice(0, SUMMARY_CHARS);
  const sentence = cut.match(/^.{80,}[.!?](?=\s)/)?.[0];
  return sentence ?? `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

function words(text) {
  const found = text
    .toLowerCase()
    .replace(/grand theft auto/g, 'gta')
    .replace(/\bvi\b/g, '6')
    .replace(/[’']s\b/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !STOP_WORDS.has(word))
    .map((word) => (word.length > 4 ? word.replace(/(ing|ed|es|s)$/, '') : word));
  return new Set(found);
}

function toEntry(item) {
  const title = headline(item);
  const text = summary(item);
  return { item, title, text, time: Date.parse(item.published), titleWords: words(title), allWords: words(`${title} ${text}`) };
}

/**
 * Joins entries from different sources that cover the same story: at least MERGE_MIN_WORDS shared words that make up
 * MERGE_MIN_SCORE of one title's weight, where rarer words weigh more. A story holds one entry per source.
 * @created Claude (claude-opus-5-5), 2026-12-20
 */
function mergeStories(entries) {
  const uses = new Map();
  for (const entry of entries) for (const word of entry.allWords) uses.set(word, (uses.get(word) ?? 0) + 1);
  const weight = (word) => Math.log(1 + entries.length / uses.get(word));
  for (const entry of entries) entry.titleWeight = [...entry.titleWords].reduce((sum, word) => sum + weight(word), 0);

  const score = (a, b) => {
    let shared = 0;
    let total = 0;
    for (const word of a.titleWords) {
      if (!b.allWords.has(word)) continue;
      shared += 1;
      total += weight(word);
    }
    return shared >= MERGE_MIN_WORDS ? total / a.titleWeight : 0;
  };

  const pairs = [];
  entries.forEach((a, i) => {
    for (const b of entries.slice(i + 1)) {
      if (a.item.feedTitle === b.item.feedTitle || Math.abs(a.time - b.time) > MERGE_WINDOW_MS) continue;
      const best = Math.max(score(a, b), score(b, a));
      if (best >= MERGE_MIN_SCORE) pairs.push({ a, b, best });
    }
  });

  const storyOf = new Map(entries.map((entry) => [entry, [entry]]));
  for (const { a, b } of pairs.sort((x, y) => y.best - x.best)) {
    const [one, two] = [storyOf.get(a), storyOf.get(b)];
    if (one === two || one.some((x) => two.some((y) => x.item.feedTitle === y.item.feedTitle))) continue;
    one.push(...two);
    for (const entry of two) storyOf.set(entry, one);
  }
  return [...new Set(storyOf.values())];
}

function toStory(entries) {
  // The entry with a summary speaks for the story, preferring one that also has a picture.
  const rank = (entry) => (entry.text ? 2 : 0) + (itemImage(entry.item) ? 1 : 0);
  const sorted = [...entries].sort((a, b) => rank(b) - rank(a));
  const [main] = sorted;
  return {
    title: main.title,
    text: main.text,
    links: sorted.map((entry) => sourceLink(entry.item)).join(' '),
    covered: entries.length,
    time: Math.max(...entries.map((entry) => entry.time)),
    illustrated: entries.some((entry) => itemImage(entry.item)),
    section: matchSection(KEYWORDS, main.title) ?? sourceSection(main.item),
  };
}

function sourceLink(item) {
  const label = (item.feedTitle ?? 'Source').replace(/[[\]]/g, '');
  if (!/^https?:\/\//i.test(item.url)) return label;
  const url = /^(?:[^()\s]|\([^()\s]*\))+$/.test(item.url) ? item.url : item.url.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  return `[${label}](${url})`;
}

function guideLine(guides) {
  const sources = [...new Set(guides.map((item) => (item.feedTitle ?? 'Source').replace(/[[\]]/g, '')))].join(', ');
  return `- ${guides.length === 1 ? '1 guide or walkthrough' : `${guides.length} guides and walkthroughs`} from ${sources}. Find them in the Read tab.`;
}

/**
 * Turns unread items into digest Markdown: a lead story, sections of stories in the sites' own words, and In brief.
 * @created Claude (claude-opus-5-5), 2026-12-20
 */
export function buildAutoDigest(items) {
  const named = items.filter((item) => item.title !== item.feedTitle);
  const isGuide = (item) => GUIDE.test(item.title) && isGuideSource(item);
  const guides = named.filter(isGuide);
  const stories = mergeStories(named.filter((item) => !isGuide(item)).map(toEntry))
    .map(toStory)
    .sort((a, b) => b.covered - a.covered || b.time - a.time);

  const write = (story) => `### ${story.title}\n${story.text} ${story.links}`;
  const parts = [];
  const lead = stories.find((story) => story.text && story.illustrated);
  if (lead) parts.push(`## Lead story\n${write(lead)}`);

  const rest = stories.filter((story) => story !== lead);
  const printed = new Set();
  for (const name of SECTIONS) {
    const chosen = rest.filter((story) => story.text && story.section === name).slice(0, STORIES_PER_SECTION);
    if (chosen.length === 0) continue;
    for (const story of chosen) printed.add(story);
    parts.push(`## ${name}\n${chosen.map(write).join('\n\n')}`);
  }

  const brief = rest.filter((story) => !printed.has(story)).map((story) => `- ${story.title} ${story.links}`);
  if (guides.length > 0) brief.push(guideLine(guides));
  if (brief.length > 0) parts.push(`## In brief\n${brief.join('\n')}`);
  return parts.join('\n\n');
}
