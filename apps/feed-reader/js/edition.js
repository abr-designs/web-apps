// Created by Claude (claude-opus-5-5)
// Date: 2026-12-20

// Reads a digest's Markdown as a newspaper edition (intro, sections, stories) and renders its front page.

import { inline, renderMarkdown } from './markdown.js';
import { escapeHtml } from './sanitize.js';

const IMAGE_LINE = /^!\[[^\]]*\]\((\S+)\)$/;

function plain(text) {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '');
}

/**
 * Returns {intro, sections: [{title, stories: [{headline, image, body}], rest}]}. Intro, body and rest are Markdown;
 * rest holds the lines of a section outside any story, such as In brief bullets or a whole bullet digest.
 * @created Claude (claude-opus-5-5), 2026-12-20
 */
export function parseEdition(markdown) {
  const edition = { intro: '', sections: [] };
  let section = null;
  let story = null;
  const openSection = (title) => {
    section = { title, stories: [], rest: '' };
    story = null;
    edition.sections.push(section);
  };
  for (const raw of (markdown ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('```')) continue;
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading && heading[1].length <= 2) {
      openSection(heading[2]);
    } else if (heading) {
      if (!section) openSection('');
      story = { headline: heading[2], image: null, body: '' };
      section.stories.push(story);
    } else if (IMAGE_LINE.test(line)) {
      const url = line.match(IMAGE_LINE)[1];
      if (story && /^https:\/\//i.test(url)) story.image ??= url;
    } else if (story) story.body += `${line}\n`;
    else if (section) section.rest += `${line}\n`;
    else edition.intro += `${line}\n`;
  }
  return edition;
}

/** The headline and picture that stand for an edition in a list. @created Claude (claude-opus-5-5), 2026-12-20 */
export function editionSummary(markdown) {
  const stories = parseEdition(markdown).sections.flatMap((section) => section.stories);
  return {
    headline: stories.length > 0 ? plain(stories[0].headline) : 'Catch-up digest',
    image: stories.find((story) => story.image)?.image ?? null,
  };
}

function renderStory(story) {
  const figure = story.image ? `<figure><img src="${escapeHtml(story.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></figure>` : '';
  return `<article class="story">${figure}<div class="story-text"><h3>${inline(story.headline)}</h3>${renderMarkdown(story.body)}</div></article>`;
}

function renderSection({ title, stories, rest }) {
  const lead = /^lead story$/i.test(title);
  const heading = title && !lead ? `<h2>${inline(title)}</h2>` : '';
  const columns = stories.length > 0 ? `<div class="stories${stories.length === 1 ? ' single' : ''}">${stories.map(renderStory).join('')}</div>` : '';
  const extra = rest.trim() ? `<div class="briefs">${renderMarkdown(rest)}</div>` : '';
  return `<section class="${lead ? 'lead' : 'section'}">${heading}${columns}${extra}</section>`;
}

/** @created Claude (claude-opus-5-5), 2026-12-20 */
export function renderEdition(digest) {
  const { intro, sections } = parseEdition(digest.markdown);
  const date = new Date(digest.created).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const count = digest.itemIds.length;
  return `<header class="masthead"><h1>The Catch-up</h1><p>${escapeHtml(date)} · ${count} ${count === 1 ? 'item' : 'items'} covered</p></header>`
    + (intro.trim() ? `<div class="intro">${renderMarkdown(intro)}</div>` : '')
    + sections.map(renderSection).join('');
}
