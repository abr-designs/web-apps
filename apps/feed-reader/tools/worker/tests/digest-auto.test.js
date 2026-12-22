// Created by Claude (claude-opus-5-5)
// Date: 2026-12-20

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './d1-shim.js';
import { createWorker } from '../src/index.js';
import { buildAutoDigest } from '../src/digest-auto.js';
import * as store from '../src/store.js';

const NOW = new Date('2026-12-20T12:00:00Z');
let nextId = 1;

function item(feedTitle, title, summary = '', extra = {}) {
  const id = nextId++;
  return { id, feedTitle, title, url: `https://example.com/${id}`, summaryHtml: summary ? `<p>${summary}</p>` : '', media: [], published: NOW.toISOString(), ...extra };
}

/** The lines under one ## heading. */
function section(markdown, name) {
  return markdown.split(/^## /m).find((part) => part.startsWith(`${name}\n`)) ?? '';
}

const sequelGd = () => item('Game Developer', '007 First Light sequel announced in conjunction with Amazon MGM', 'A sequel has already been announced.', { media: ['https://img.test/007.jpg'] });
const sequelVgc = (extra) => item('VGC News', '007 First Light is officially getting a sequel', '', extra);

test('two sources on one story merge, using the summarized item and linking both', () => {
  const [gd, vgc] = [sequelGd(), sequelVgc()];
  const md = buildAutoDigest([vgc, gd]);
  assert.equal(md.match(/007 First Light/g).length, 1);
  assert.ok(md.includes(`### ${gd.title}\nA sequel has already been announced. [Game Developer](${gd.url}) [VGC News](${vgc.url})`), md);
});

test('stories from one source, or more than three days apart, stay separate', () => {
  const old = new Date(NOW.getTime() - 4 * 864e5).toISOString();
  assert.equal(buildAutoDigest([sequelGd(), sequelVgc({ published: old })]).match(/007 First Light/g).length, 2);
  assert.equal(buildAutoDigest([sequelVgc(), sequelVgc()]).match(/007 First Light/g).length, 2);
});

test('the lead story is the most covered one with a summary and a picture', () => {
  const newest = item('Game Developer', 'Blackbird Interactive unionizes', 'Over 90 percent voted yes.', { media: ['https://img.test/b.jpg'], published: '2026-12-20T13:00:00Z' });
  const md = buildAutoDigest([newest, sequelGd(), sequelVgc()]);
  assert.match(section(md, 'Lead story'), /007 First Light/);
  assert.match(section(md, 'Industry news'), /Blackbird/);
  assert.equal(section(buildAutoDigest([item('Game Developer', 'No picture here', 'Text.')]), 'Lead story'), '');
});

test('keywords pick the section first, then the source', () => {
  const md = buildAutoDigest([
    item('80 Level', 'Build a Forest With This Unity Asset Pack', 'A.'),
    item('80 Level', 'Forest Spirit Made in Houdini', 'B.'),
    item('Catlike Coding', 'Hex Map 5.8', 'C.'),
    item('itch.io posts', 'MetalNext beta', 'D.'),
    item('Game Developer', 'Yager files for insolvency', 'E.'),
    item('Some blog', 'A quiet afternoon', 'F.'),
  ]);
  assert.match(section(md, 'Unity and tech'), /Asset Pack[\s\S]*Hex Map|Hex Map[\s\S]*Asset Pack/);
  assert.match(section(md, 'Art and demos'), /Forest Spirit/);
  assert.match(section(md, 'Releases'), /MetalNext/);
  assert.match(section(md, 'Industry news'), /Yager/);
  assert.match(section(md, 'Other'), /quiet afternoon/);
  assert.deepEqual(md.match(/^## .*/gm), ['## Industry news', '## Unity and tech', '## Art and demos', '## Releases', '## Other']);
});

test('a section holds 8 stories; the rest and headline-only stories go to In brief', () => {
  const names = ['Alder', 'Birch', 'Cedar', 'Dogwood', 'Elm', 'Fir', 'Ginkgo', 'Hazel', 'Ironwood', 'Juniper'];
  const md = buildAutoDigest([...names.map((n) => item('80 Level', `${n} sculpture`, 'Made by hand.')), item('VGC News', 'Mega Man has a new voice actor')]);
  assert.equal(section(md, 'Art and demos').match(/^### /gm).length, 8);
  const brief = section(md, 'In brief');
  assert.equal(brief.match(/^- /gm).length, 3);
  assert.match(brief, /^- Mega Man has a new voice actor \[VGC News\]\(https:\/\/example\.com\/\d+\)$/m);
});

test('game guides collapse into one line, while tutorials stay stories', () => {
  const md = buildAutoDigest([
    item('VGC News', 'GTA 6: Full Alien UFO questline walkthrough'),
    item('VGC News', 'GTA 6: Ocelot Jugular vehicle location'),
    item('80 Level', 'A Guide to Sculpting Hair', 'Step by step.'),
  ]);
  assert.match(section(md, 'In brief'), /^- 2 guides and walkthroughs from VGC News\./m);
  assert.doesNotMatch(md, /Alien|Jugular/);
  assert.match(section(md, 'Art and demos'), /Guide to Sculpting Hair/);
});

test('a title that is an address becomes words, and an item named after its source is left out', () => {
  const md = buildAutoDigest([
    item('IGN PC', 'https://www.ign.com/articles/rsg-triumph-at-the-2026-invitational', '1d ago - The finals are over. (Feed generated with FetchRSS )'),
    item('VGC News', 'VGC News'),
  ]);
  assert.match(md, /^### Rsg triumph at the 2026 invitational\nThe finals are over\. \[IGN PC\]/m);
  assert.doesNotMatch(md, /FetchRSS|1d ago|In brief/);
});

test('a summary that only repeats the title counts as none, and long ones end at a sentence', () => {
  const repeat = item('VGC News', 'Mega Man has a new voice actor', 'Mega Man has a new voice actor&nbsp;&nbsp;Video Games Chronicle');
  const long = item('GDC', 'Sound design talk', `${'One sentence here. '.repeat(30)}`);
  const md = buildAutoDigest([repeat, long]);
  assert.match(section(md, 'In brief'), /Mega Man/);
  const body = md.match(/### Sound design talk\n(.*) \[GDC\]/)[1];
  assert.ok(body.length <= 300 && body.endsWith('here.'), body);
});

test('feed text cannot add links, images, headings or bullets', () => {
  const md = buildAutoDigest([
    item('80 Level', 'Wyrm [x](https://evil.test) ![y](https://evil.test/i.png)\n## Fake', '# Big [z](https://evil.test)'),
    item('80 Level', 'Dash first', '- not a bullet'),
    item('80 Level', 'No link', 'Text.', { url: '' }),
  ]);
  assert.doesNotMatch(md, /\]\(https:\/\/evil/);
  assert.deepEqual(md.match(/^## .*/gm), ['## Art and demos']);
  assert.doesNotMatch(md, /^[-#] /m);
  assert.match(md, /^Text\. 80 Level$/m);
});

async function setup(items) {
  const env = { DB: createTestDb(), PASSPHRASE: 'p' };
  for (const name of new Set(items.map((i) => i.feedTitle))) {
    const feedId = await store.addFeed(env.DB, { title: name, url: `https://feeds.test/${encodeURIComponent(name)}` });
    await store.upsertItems(env.DB, feedId, items.filter((i) => i.feedTitle === name), NOW);
  }
  const worker = createWorker({ fetchFn: () => assert.fail('no network call expected'), now: () => NOW });
  const post = () => worker.fetch(new Request('https://w.test/digest/auto', { method: 'POST', headers: { Authorization: 'Bearer p', 'Content-Type': 'application/json' }, body: '{}' }), env);
  return { env, post };
}

test('POST /digest/auto stores an illustrated digest covering every unread item', async () => {
  const { env, post } = await setup([sequelGd(), sequelVgc(), item('VGC News', 'VGC News')]);
  const res = await post();
  assert.equal(res.status, 201);
  const digest = await res.json();
  assert.equal(digest.itemIds.length, 3);
  assert.match(digest.markdown, /^!\[\]\(https:\/\/img\.test\/007\.jpg\)$/m);
  assert.deepEqual((await store.listDigests(env.DB))[0], digest);
});

test('POST /digest/auto with nothing unread returns 400 and stores nothing', async () => {
  const { env, post } = await setup([]);
  const res = await post();
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'nothing unread' });
  assert.equal((await store.listDigests(env.DB)).length, 0);
});
