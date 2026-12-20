// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Feed Reader Worker: JSON API over D1.

import { HttpError, corsHeaders, isAuthorized, json } from './http.js';
import * as store from './store.js';
import { refreshAll } from './fetcher.js';
import { parseOpml } from './opml.js';
import { createAutoDigest, createDigest, digestPrompt, saveExternalDigest } from './digest.js';

const MAX_READ_IDS = 1000;

function readIds(body) {
  if (!Array.isArray(body.ids) || !body.ids.every(Number.isInteger)) throw new HttpError(400, 'ids must be an array of integers');
  if (body.ids.length > MAX_READ_IDS) throw new HttpError(400, `at most ${MAX_READ_IDS} ids per call`);
  return body.ids;
}

// Counts wrong passphrases per address when the AUTH_LIMITER rate-limit binding is configured.
async function tooManyFailures(request, env) {
  if (!env.AUTH_LIMITER) return false;
  const { success } = await env.AUTH_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
  return !success;
}

const ROUTES = [
  ['GET', /^\/items$/, async ({ env, url }) => {
    const state = url.searchParams.get('state') ?? 'unread';
    if (!['unread', 'read', 'saved'].includes(state)) throw new HttpError(400, 'state must be unread, read or saved');
    const feedId = Number(url.searchParams.get('feed')) || undefined;
    return { items: await store.listItems(env.DB, { state, feedId }) };
  }],
  ['POST', /^\/items\/read$/, async ({ env, body, now }) => {
    if (body.undo !== undefined) {
      if (!Number.isInteger(body.undo)) throw new HttpError(400, 'undo must be the batch id a mark-read returned');
      return { ids: await store.undoRead(env.DB, body.undo) };
    }
    const ids = readIds(body);
    return { ids, batch: await store.markRead(env.DB, ids, now) };
  }],
  ['POST', /^\/items\/(\d+)\/save$/, async ({ env, body, params, now }) => {
    await store.saveItem(env.DB, Number(params[0]), typeof body.note === 'string' ? body.note : null, now);
    return { ok: true };
  }],
  ['DELETE', /^\/items\/(\d+)\/save$/, async ({ env, params }) => {
    await store.unsaveItem(env.DB, Number(params[0]));
    return { ok: true };
  }],
  ['GET', /^\/feeds$/, async ({ env }) => ({ feeds: await store.listFeeds(env.DB) })],
  ['POST', /^\/feeds$/, async ({ env, body }) => {
    if (typeof body.url !== 'string' || !/^https?:\/\//.test(body.url)) throw new HttpError(400, 'url must be an http(s) URL');
    const known = await store.listFeeds(env.DB);
    if (known.some((f) => f.url === body.url)) throw new HttpError(409, 'feed already added');
    const id = await store.addFeed(env.DB, { title: body.title || body.url, url: body.url, siteUrl: body.siteUrl ?? '' });
    return [201, { id }];
  }],
  ['POST', /^\/feeds\/import$/, async ({ env, body }) => {
    const known = new Set((await store.listFeeds(env.DB)).map((f) => f.url));
    const fresh = parseOpml(body.text ?? '').filter((f) => !known.has(f.url));
    for (const feed of fresh) await store.addFeed(env.DB, feed);
    return { added: fresh.length };
  }],
  ['GET', /^\/digests$/, async ({ env }) => ({ digests: await store.listDigests(env.DB) })],
  ['GET', /^\/config$/, async ({ env }) => ({ claudeApi: Boolean(env.ANTHROPIC_API_KEY) })],
  ['GET', /^\/digest\/prompt$/, async ({ env }) => digestPrompt(env)],
  ['POST', /^\/digests$/, async ({ env, body, now }) => [201, await saveExternalDigest(env, body, now)]],
  ['POST', /^\/digest\/auto$/, async ({ env, now }) => [201, await createAutoDigest(env, now)]],
  ['POST', /^\/digest$/, async ({ env, fetchFn, now }) => createDigest(env, fetchFn, now)],
  ['POST', /^\/refresh$/, async ({ env, fetchFn, now }) => refreshAll(env, fetchFn, now)],
  ['DELETE', /^\/feeds\/(\d+)$/, async ({ env, params }) => {
    await store.removeFeed(env.DB, Number(params[0]));
    return { ok: true };
  }],
];

async function readBody(request) {
  if (request.method !== 'POST') return {};
  const type = request.headers.get('Content-Type') ?? '';
  if (!type.includes('application/json')) return { text: await request.text() };
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
}

/**
 * Builds the Worker with injectable fetch and clock, so tests can stub the network and time.
 * @created Claude (claude-opus-5-5), 2026-12-17
 */
export function createWorker({ fetchFn = (...args) => fetch(...args), now = () => new Date() } = {}) {
  return {
    async fetch(request, env) {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
      if (!isAuthorized(request, env.PASSPHRASE)) {
        if (await tooManyFailures(request, env)) return json(request, 429, { error: 'too many attempts, wait a minute' });
        return json(request, 401, { error: 'unauthorized' });
      }
      const url = new URL(request.url);
      for (const [method, pattern, handler] of ROUTES) {
        const match = request.method === method && url.pathname.match(pattern);
        if (!match) continue;
        try {
          const result = await handler({ request, env, url, params: match.slice(1), body: await readBody(request), now: now(), fetchFn });
          const [status, data] = Array.isArray(result) ? result : [200, result];
          return json(request, status, data);
        } catch (error) {
          if (error instanceof HttpError) return json(request, error.status, { error: error.message });
          console.error(error);
          return json(request, 500, { error: 'internal error' });
        }
      }
      return json(request, 404, { error: 'not found' });
    },
    async scheduled(event, env, ctx) {
      ctx.waitUntil(refreshAll(env, fetchFn, now()));
    },
  };
}

export default createWorker();
