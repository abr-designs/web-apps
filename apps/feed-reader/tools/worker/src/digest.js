// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Writes a themed catch-up digest of unread items with Claude.

import Anthropic from '@anthropic-ai/sdk';
import { HttpError } from './http.js';
import { decodeEntities } from './parse.js';
import * as store from './store.js';

export const DIGEST_MODEL = 'claude-opus-5-5';
const MAX_ITEMS = 200;
const SUMMARY_CHARS = 300;

function plainText(html) {
  return decodeEntities((html ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, SUMMARY_CHARS);
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function buildDigestPrompt(items) {
  const list = items.map((item, i) => `${i + 1}. ${item.title}\n   Source: ${item.feedTitle ?? 'Unknown'}\n   URL: ${item.url}\n   ${plainText(item.summaryHtml)}`).join('\n\n');
  return `You are writing a catch-up briefing for a game developer who reads these sources to keep up with the industry and with Unity and tech work.

Write the briefing in Markdown, grouped under these headings, in this order, leaving out any heading with no items: Industry news, Unity and tech, Art and demos, Releases, Other.

Under each heading, write one bullet per story: one or two plain sentences on what happened and why it matters to a game developer. When several items cover the same story, merge them into one bullet. End every bullet with a link to each item it covers, written as [source](url), using the item's source name and URL. Do not invent details that are not in the items. Start with the first heading, with no introduction.

Items:

${list}`;
}

/**
 * Sends the newest unread items to Claude and stores the resulting digest.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export async function createDigest(env, fetchFn, now) {
  const items = await store.listItems(env.DB, { state: 'unread', limit: MAX_ITEMS });
  if (items.length === 0) throw new HttpError(400, 'nothing unread');

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, fetch: fetchFn });
  let response;
  try {
    response = await client.beta.messages.create({
      model: DIGEST_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [{ role: 'user', content: buildDigestPrompt(items) }],
    });
  } catch (error) {
    if (error instanceof Anthropic.APIError) throw new HttpError(502, `Claude: ${error.message}`);
    throw error;
  }
  if (response.stop_reason === 'refusal') throw new HttpError(502, 'Claude declined to write this digest');

  const markdown = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n').trim();
  const itemIds = items.map((item) => item.id);
  const id = await store.addDigest(env.DB, itemIds, markdown, now);
  return { id, created: now.toISOString(), itemIds, markdown };
}
