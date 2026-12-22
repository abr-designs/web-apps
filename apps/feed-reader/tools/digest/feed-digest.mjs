#!/usr/bin/env node
// Created by Claude (claude-opus-5-5)
// Date: 2026-12-17

// Lets a Claude Code session write a Feed Reader digest on the user's plan instead of the API.
//   node feed-digest.mjs prompt             prints the digest prompt, remembers the item ids
//   node feed-digest.mjs save <file.md>     saves the digest Markdown (or stdin with "-")
// Config: FEED_READER_URL and FEED_READER_PASSPHRASE, from the environment or a .env file beside this script.

import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from '../../js/api.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export function loadConfig(dir, env) {
  const file = {};
  const envPath = join(dir, '.env');
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (match) file[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
    }
  }
  const url = env.FEED_READER_URL ?? file.FEED_READER_URL;
  const passphrase = env.FEED_READER_PASSPHRASE ?? file.FEED_READER_PASSPHRASE;
  if (!url || !passphrase) throw new Error(`Set FEED_READER_URL and FEED_READER_PASSPHRASE in ${envPath} or the environment.`);
  return { url, passphrase };
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function runPrompt({ api, pendingPath, write }) {
  const { prompt, itemIds } = await api.get('/digest/prompt');
  writeFileSync(pendingPath, JSON.stringify({ itemIds }));
  write(prompt);
}

/** @created Claude (claude-opus-5-5), 2026-12-17 */
export async function runSave({ api, pendingPath, markdown }) {
  if (!existsSync(pendingPath)) throw new Error('No pending digest. Run the prompt step first.');
  const { itemIds } = JSON.parse(readFileSync(pendingPath, 'utf8'));
  const saved = await api.post('/digests', { markdown, itemIds });
  rmSync(pendingPath);
  return saved;
}

async function main([command, file]) {
  const { url, passphrase } = loadConfig(HERE, process.env);
  const api = createApi({ baseUrl: url, passphrase });
  const pendingPath = join(HERE, '.pending.json');
  if (command === 'prompt') return runPrompt({ api, pendingPath, write: (text) => process.stdout.write(`${text}\n`) });
  if (command === 'save' && file) {
    const markdown = readFileSync(file === '-' ? 0 : file, 'utf8');
    const saved = await runSave({ api, pendingPath, markdown });
    return console.log(`Saved digest ${saved.id} covering ${saved.itemIds.length} items.`);
  }
  throw new Error('Usage: node feed-digest.mjs prompt | save <file.md | ->');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
