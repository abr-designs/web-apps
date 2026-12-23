---
created_by: Claude (claude-opus-5-5)
date: 2026-12-21
---

# Favourite Things Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static app at `apps/favourite-things/` where a person builds a list of favourite songs, movies, shows, games, and books with notes, and shares it as one link that opens a read-only landing page.

**Architecture:** One `index.html` with two modes: `#d=<payload>` renders the viewer, anything else the editor. Pure ES modules (`.mjs`, testable under `node --test`) hold the codec, sanitising, link parsing, provider mapping, and draft logic; two DOM modules (`viewer.mjs`, `editor.mjs`) render on top of them. No dependencies, no build step.

**Tech Stack:** HTML, CSS, vanilla JavaScript ES modules, `CompressionStream`/`DecompressionStream` (`deflate-raw`), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-favourite-things-design.md`

## Global Constraints

- Worktree `D:/Repos/weba-wt/favourite-things`, branch `apps/favourite-things`. Run every command from the worktree root.
- Fully client-side. No server, Worker, proxy, API key, or third-party library.
- Sources: Spotify oEmbed `https://open.spotify.com/oembed?url=`, iTunes Search `https://itunes.apple.com/search`, Open Library `https://openlibrary.org/search.json`. No Steam API call.
- Palette P3 Evergreen. Light: bg `#F3F6F2`, surface `#FFFFFF`, text `#1E2B24`, muted `#66756C`, accent `#2E7D5B`, accent 2 `#B08A12`. Dark: bg `#111A15`, surface `#1A261F`, text `#E7EFE9`, muted `#93A399`, accent `#5CC092`, accent 2 `#E2BE4A`.
- Layout A, category shelves, in kind order: Songs, Movies, Shows, Games, Books.
- Default title copy: `{Name}'s Favourites of {Year}`; a non-empty title override replaces it completely.
- Share link warning threshold: 4,000 characters (soft, no cap).
- localStorage key `favourite-things:draft` (draft) and `favourite-things:theme` (theme choice).
- Every page carries the two logo lines (`<link rel="stylesheet" href="logo/logo.css">` in `<head>`, `<img class="app-logo" src="logo/senor_claude.png" alt="">` first in `<body>`), then `node scripts/sync-logo.mjs`.
- Attribution header on every new file (`// Created by Claude (claude-opus-5-5)` / `// Date: 2026-12-21` for JS; `/* */` for CSS; `<!-- -->` for HTML) and an `@created` doc comment on new functions, per `~/.claude/templates/code-attribution.md`.
- No em dashes in code comments, copy, or docs. UI copy in sentence case.
- Commit through the `commit` skill (stage first, args `coded="Opus 5.5" reviewed=no intent="..."`).

## Review Focus

1. A share link truncated or mangled by a chat app: the page shows "This link looks incomplete" with the Create your own button, never a blank page or console crash. Pinned in Task 1 (`decodeList rejects truncated input`) and Task 5 (viewer error state).
2. A hand-crafted hostile link (`javascript:` URLs, foreign image hosts, HTML in notes): unsafe items or fields are dropped and all text renders as text. Pinned in Task 2.
3. A visitor with their own draft opens a friend's link: their draft is neither read nor overwritten. Pinned in Task 4 (`modeFor`) and Task 5/6 wiring.
4. A source is offline, slow, or returns nothing while adding: an inline message appears and the editor stays usable. Pinned in Task 3 (`lookup failures reject with LookupError`).
5. Real-world link variants: Spotify `?si=` and `/intl-xx/` paths, Steam links with and without a name slug, and unsupported short links (`spotify.link`), which get a clear "paste the full link" message. Pinned in Task 3.

---

## Data model (shared by all tasks)

```js
// List (in memory and in localStorage)
{ v: 1, name: "", year: 2026, title: "", intro: "", items: Item[] }

// Item
{ kind: "song"|"movie"|"show"|"game"|"book",
  id: string,      // song "track:<id>"|"album:<id>"|"playlist:<id>"; movie/show iTunes id digits; game Steam app id digits; book "/works/OL123W"
  title: string,   // editable
  sub: string,     // editable; movie/show: release year; book: author; song: optional artist
  img: string,     // compact image key, see Task 2; "" for game (derived from id)
  note: string }
```

Field caps applied by `sanitizeList`: `name` 60, `title` 120, `intro` 160, item `title` 120, `sub` 120, `note` 500 characters.

---

### Task 1: Payload codec

**Files:**
- Create: `apps/favourite-things/js/codec.mjs`
- Test: `apps/favourite-things/tests/codec.test.mjs`

**Interfaces:**
- Produces: `encodeList(list: List) -> Promise<string>` (base64url, no padding); `decodeList(payload: string) -> Promise<object>` (raw object, not yet sanitised; rejects with `CodecError` on bad input); `class CodecError extends Error`.

- [ ] **Step 1: Write the failing tests**

```js
test('round trips a list with unicode notes', async () => {
  const list = { v: 1, name: 'Zoë', year: 2026, title: '', intro: 'Année 🎉', items: [
    { kind: 'book', id: '/works/OL45804W', title: 'Dune', sub: 'Frank Herbert', img: '8231856', note: 'Spice ✨' }] };
  assert.deepEqual(await decodeList(await encodeList(list)), list);
});
test('output is URL safe', async () => {
  assert.match(await encodeList(sample), /^[A-Za-z0-9_-]+$/);
});
test('uses short keys on the wire', async () => { /* decode via raw inflate helper; assert JSON has keys n,y,it and no "items" */ });
test('decodeList rejects truncated input', async () => {
  const s = await encodeList(sample);
  await assert.rejects(decodeList(s.slice(0, s.length - 8)), CodecError);
});
test('decodeList rejects garbage and empty strings', async () => {
  await assert.rejects(decodeList('!!!'), CodecError);
  await assert.rejects(decodeList(''), CodecError);
});
test('decodeList rejects an unknown version', async () => { /* encode {v:99,...} via raw helper; rejects CodecError */ });
```

- [ ] **Step 2: Run** `node --test apps/favourite-things/tests/` and confirm FAIL (module not found).
- [ ] **Step 3: Implement** in `codec.mjs`. Wire keys: list `{v,n,y,t,i,it}`, item `{k,d,ti,s,im,no}`, kinds `song:s movie:m show:t game:g book:b`; omit empty strings on the wire and restore them as `""`. JSON → UTF-8 → `CompressionStream('deflate-raw')` → base64url. Any failure in decode (base64, inflate, JSON, `v !== 1`) throws `CodecError`.
- [ ] **Step 4: Run** the tests and confirm PASS.
- [ ] **Step 5: Commit** (also stage this plan and the spec).

### Task 2: Sanitising, links, and images

**Files:**
- Create: `apps/favourite-things/js/items.mjs`
- Test: `apps/favourite-things/tests/items.test.mjs`

**Interfaces:**
- Consumes: data model.
- Produces: `KINDS` (ordered array `['song','movie','show','game','book']`), `KIND_LABELS` (`{song:'Songs',movie:'Movies',show:'Shows',game:'Games',book:'Books'}`), `sanitizeList(raw: object) -> List`, `linkFor(item) -> string`, `imageFor(item) -> string` (`""` when none), `compactImage(kind, url) -> string`, `headerTitle(list) -> string`, `shelvesFor(list) -> Array<{kind, label, items}>` (non-empty kinds only, in `KINDS` order).

Rules:

| kind | valid id | `linkFor` | `img` key | `imageFor` |
|---|---|---|---|---|
| song | `/^(track\|album\|playlist):[A-Za-z0-9]{10,40}$/` | `https://open.spotify.com/{type}/{id}` | `i:<hash>` from `i.scdn.co/image/<hash>` or `image-cdn-*.spotifycdn.com/image/<hash>`; `m:<path>` from `mosaic.scdn.co/<path>` | `https://i.scdn.co/image/<hash>` or `https://mosaic.scdn.co/<path>` |
| movie | digits | `https://letterboxd.com/search/films/{encodeURIComponent(title)}/` | path between `mzstatic.com/image/thumb/` and the final `/<size>bb.<ext>` | `https://is1-ssl.mzstatic.com/image/thumb/{key}/600x600bb.jpg` |
| show | digits | `https://www.imdb.com/find/?q={encodeURIComponent(title + (/^\d{4}$/.test(sub) ? ' ' + sub : ''))}&s=tt&ttype=tv` | as movie | as movie |
| game | digits | `https://store.steampowered.com/app/{id}/` | `""` | `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{id}/header.jpg` |
| book | `/^\/works\/OL\d+W$/` | `https://openlibrary.org{id}` | digits (Open Library `cover_i`) | `https://covers.openlibrary.org/b/id/{key}-L.jpg` |

Image keys must match `/^[A-Za-z0-9._\/-]+$/` (and `m:`/`i:` prefixes for songs); otherwise `img` becomes `""`. Items with an unknown kind or invalid id are dropped. Non-string text fields become `""`; all text is trimmed and capped (see data model). `year` must be an integer 1900 to 2100, else the current year.

- [ ] **Step 1: Write the failing tests**

```js
test('drops items with unknown kind or bad id', () => {
  const l = sanitizeList({ v:1, items: [{ kind:'game', id:'javascript:alert(1)' }, { kind:'virus', id:'1' }, { kind:'game', id:'620', title:'Portal 2' }] });
  assert.deepEqual(l.items.map(i => i.id), ['620']);
});
test('foreign or malformed image keys are cleared', () => {
  assert.equal(sanitizeList({ v:1, items:[{ kind:'book', id:'/works/OL1W', img:'"><script>' }] }).items[0].img, '');
});
test('caps note length at 500', () => { /* note of 600 chars -> length 500 */ });
test('linkFor builds each kind', () => {
  assert.equal(linkFor({ kind:'song', id:'track:4uLU6hMCjMI75M1A2tKUQC' }), 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
  assert.equal(linkFor({ kind:'movie', id:'1', title:'Dune: Part Two' }), 'https://letterboxd.com/search/films/Dune%3A%20Part%20Two/');
  assert.equal(linkFor({ kind:'show', id:'1', title:'Severance', sub:'2022' }), 'https://www.imdb.com/find/?q=Severance%202022&s=tt&ttype=tv');
  assert.equal(linkFor({ kind:'game', id:'620' }), 'https://store.steampowered.com/app/620/');
  assert.equal(linkFor({ kind:'book', id:'/works/OL45804W' }), 'https://openlibrary.org/works/OL45804W');
});
test('compactImage and imageFor round trip iTunes artwork', () => {
  const k = compactImage('movie', 'https://is3-ssl.mzstatic.com/image/thumb/Video126/v4/aa/bb/cc/x.jpg/100x100bb.jpg');
  assert.equal(k, 'Video126/v4/aa/bb/cc/x.jpg');
  assert.equal(imageFor({ kind:'movie', img:k }), 'https://is1-ssl.mzstatic.com/image/thumb/Video126/v4/aa/bb/cc/x.jpg/600x600bb.jpg');
});
test('compactImage handles both Spotify hosts and rejects others', () => {
  assert.equal(compactImage('song', 'https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02abc'), 'i:ab67616d00001e02abc');
  assert.equal(compactImage('song', 'https://evil.example/image/x'), '');
});
test('game image comes from the id', () => { /* imageFor({kind:'game', id:'620'}) equals the akamai header URL */ });
test('headerTitle uses override, else name and year, else year alone', () => {
  assert.equal(headerTitle({ name:'Alex', year:2026, title:'' }), "Alex's Favourites of 2026");
  assert.equal(headerTitle({ name:'Alex', year:2026, title:'My 2026 in things' }), 'My 2026 in things');
  assert.equal(headerTitle({ name:'', year:2026, title:'' }), 'Favourites of 2026');
});
test('shelvesFor hides empty categories and keeps kind order', () => {
  const s = shelvesFor({ items:[{ kind:'book', id:'/works/OL1W' }, { kind:'song', id:'track:aaaaaaaaaaaa' }] });
  assert.deepEqual(s.map(x => x.kind), ['song', 'book']);
});
```

- [ ] **Step 2: Run** `node --test apps/favourite-things/tests/` and confirm the new tests FAIL.
- [ ] **Step 3: Implement** the exports in `items.mjs`.
- [ ] **Step 4: Run** and confirm PASS.
- [ ] **Step 5: Commit.**

### Task 3: Link parsers and providers

**Files:**
- Create: `apps/favourite-things/js/providers.mjs`
- Test: `apps/favourite-things/tests/providers.test.mjs`

**Interfaces:**
- Consumes: `compactImage` (Task 2).
- Produces:
  - `parseSpotifyUrl(text) -> {type, id} | null` and `parseSteamUrl(text) -> {id, title} | null` (pure).
  - `class LookupError extends Error` with `code`: `'unsupported-link' | 'not-found' | 'network'`.
  - `lookupSpotify(text, fetchImpl = fetch) -> Promise<Item>`, `lookupSteam(text) -> Item` (sync, throws `LookupError('unsupported-link')`).
  - `searchScreen(term, kind: 'movie'|'show', fetchImpl = fetch) -> Promise<Item[]>` and `searchBooks(term, fetchImpl = fetch) -> Promise<Item[]>`, at most 8 results each.
  - `screenProvider` object `{ search: searchScreen }` that the editor calls, so a TMDB provider can replace it later (spec approach B).
  - Pure mappers, exported for tests: `mapItunes(json, kind) -> Item[]`, `mapOpenLibrary(json) -> Item[]`, `mapSpotifyOembed(json, {type,id}) -> Item`.

Source details:
- Spotify: accept `open.spotify.com/(intl-xx/)?(track|album|playlist)/<id>` with any query string. Fetch `https://open.spotify.com/oembed?url=` + `encodeURIComponent('https://open.spotify.com/{type}/{id}')`; title from `title`, image from `thumbnail_url`, `sub` empty.
- Steam: accept `store.steampowered.com/app/<id>(/<Slug>)?`. Title is the slug with `_` replaced by spaces, else `Steam app <id>`.
- iTunes: `https://itunes.apple.com/search?term=<t>&media=movie&entity=movie&limit=8` (id `trackId`, title `trackName`) or `media=tvShow&entity=tvSeason&limit=25` (id `collectionId`, title `artistName`, deduplicated by `artistName`, keep first 8). `sub` is the 4-digit year of `releaseDate`; image from `artworkUrl100`.
- Open Library: `https://openlibrary.org/search.json?q=<t>&fields=key,title,author_name,first_publish_year,cover_i&limit=8`; `sub` first `author_name`; `img` `String(cover_i)` or `""`.
- Any rejected fetch or non-OK response throws `LookupError('network')`; an empty result from Spotify throws `LookupError('not-found')`; empty searches resolve `[]`.

- [ ] **Step 1: Write the failing tests** (fixtures inline as small JSON objects)

```js
test('parseSpotifyUrl handles intl paths and share params', () => {
  assert.deepEqual(parseSpotifyUrl('https://open.spotify.com/intl-fr/track/4uLU6hMCjMI75M1A2tKUQC?si=abc'), { type:'track', id:'4uLU6hMCjMI75M1A2tKUQC' });
  assert.equal(parseSpotifyUrl('https://spotify.link/xyz'), null);
});
test('parseSteamUrl with and without slug', () => {
  assert.deepEqual(parseSteamUrl('https://store.steampowered.com/app/620/Portal_2/'), { id:'620', title:'Portal 2' });
  assert.deepEqual(parseSteamUrl('store.steampowered.com/app/620'), { id:'620', title:'Steam app 620' });
});
test('lookupSteam rejects non-Steam links', () => {
  assert.throws(() => lookupSteam('https://example.com/app/1'), e => e instanceof LookupError && e.code === 'unsupported-link');
});
test('mapItunes dedupes TV seasons by show name', () => { /* two seasons of one show -> one item, title = artistName, sub = '2022' */ });
test('mapOpenLibrary maps cover and author', () => { /* {docs:[{key:'/works/OL1W',title:'Dune',author_name:['Frank Herbert'],cover_i:8231856}]} -> img '8231856', sub 'Frank Herbert' */ });
test('lookup failures reject with LookupError', async () => {
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));
  await assert.rejects(searchBooks('dune', offline), e => e.code === 'network');
  await assert.rejects(lookupSpotify('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', offline), e => e.code === 'network');
});
test('empty search resolves to no results', async () => {
  const empty = async () => ({ ok:true, json: async () => ({ results: [] }) });
  assert.deepEqual(await searchScreen('zzzz', 'movie', empty), []);
});
```

- [ ] **Step 2: Run** and confirm FAIL.
- [ ] **Step 3: Implement** `providers.mjs`.
- [ ] **Step 4: Run** and confirm PASS.
- [ ] **Step 5: Commit.**

### Task 4: Draft storage and mode selection

**Files:**
- Create: `apps/favourite-things/js/draft.mjs`
- Test: `apps/favourite-things/tests/draft.test.mjs`

**Interfaces:**
- Consumes: `sanitizeList` (Task 2).
- Produces: `emptyList(now = new Date()) -> List`; `loadDraft(storage = localStorage) -> List` (sanitised, `emptyList()` when missing, corrupt, or storage throws); `saveDraft(list, storage = localStorage) -> boolean` (false when storage throws, such as quota or private mode); `modeFor(hash: string) -> {mode:'view', payload} | {mode:'edit'}` (`view` only for `#d=` with a non-empty payload).

- [ ] **Step 1: Write the failing tests**

```js
test('modeFor picks view only for #d= with a payload', () => {
  assert.deepEqual(modeFor('#d=abc'), { mode:'view', payload:'abc' });
  assert.deepEqual(modeFor('#d='), { mode:'edit' });
  assert.deepEqual(modeFor(''), { mode:'edit' });
});
test('loadDraft returns an empty list for corrupt JSON', () => { /* fake storage getItem -> '{oops' ; items.length === 0, year === current year */ });
test('saveDraft returns false when storage throws', () => { /* setItem throws QuotaExceededError -> false */ });
test('draft round trips through storage', () => { /* save then load equals sanitised input */ });
```

- [ ] **Step 2: Run** and confirm FAIL.
- [ ] **Step 3: Implement** `draft.mjs`.
- [ ] **Step 4: Run** and confirm PASS.
- [ ] **Step 5: Commit.**

### Task 5: Page shell, theme, and viewer

**Files:**
- Create: `apps/favourite-things/index.html`, `apps/favourite-things/css/style.css`, `apps/favourite-things/js/main.mjs`, `apps/favourite-things/js/viewer.mjs`, `apps/favourite-things/js/theme.mjs`, `apps/favourite-things/js/cards.mjs`, `apps/favourite-things/app.json`
- Generated: `apps/favourite-things/logo/` (by `node scripts/sync-logo.mjs`)

**Interfaces:**
- Consumes: `decodeList`, `CodecError` (Task 1); `sanitizeList`, `shelvesFor`, `headerTitle`, `linkFor`, `imageFor`, `KIND_LABELS` (Task 2); `modeFor` (Task 4).
- Produces: `renderCard(item, {editable:false}) -> HTMLElement` in `cards.mjs` (an `<a>` to `linkFor(item)` with `target="_blank" rel="noopener noreferrer"`, image from `imageFor(item)` with `alt` = title and a placeholder tile on `error` or empty, title, sub, note, and a type label "Album"/"Playlist" for non-track songs; all text via `textContent`); `renderViewer(root, list)` and `renderViewerError(root)` in `viewer.mjs`; `initTheme(toggleButton)` in `theme.mjs`; `main.mjs` boots by `modeFor(location.hash)` and re-boots on `hashchange`.

Details:
- `index.html`: `<meta name="referrer" content="no-referrer">`, the two logo lines, a top bar (theme toggle left with `aria-label="Switch to dark theme"`/`"Switch to light theme"`, mode actions right), `<main id="app">`, `<script type="module" src="js/main.mjs">`.
- CSS: palette as custom properties on `:root` and `:root[data-theme="dark"]`; with no stored choice the theme follows `prefers-color-scheme`. Shelves are horizontal scroll rows (`scroll-snap-type: x`) of fixed-width cards; posters keep their aspect (songs and books square/portrait, games 460:215 header). Hero title in a serif stack (`Georgia, serif`), centred.
- Viewer: hero (`headerTitle`, intro), then one `<section>` per `shelvesFor(list)` entry with an `<h2>` of `KIND_LABELS`. Top-right action: "Create your own" link to `location.pathname`. The viewer never imports `draft.mjs`'s save or load.
- Error state (any `CodecError`): heading "This link looks incomplete", body "It may have been cut off when it was shared. Ask for the link again, or make your own list.", and the Create your own button.
- Missing `CompressionStream`: heading "This browser can't open favourites links", body "Try a recent version of Chrome, Edge, Firefox, or Safari."
- `app.json`: `{"name": "Favourite Things", "description": "Share your favourite songs, movies, shows, games, and books of the year in one link.", "icon": "star", "color": "teal"}`.

- [ ] **Step 1: Build** the files above, run `node scripts/sync-logo.mjs`.
- [ ] **Step 2: Create a fixture link:** in the browser console of the served page, `encodeList` a list with one song, one movie, one game, no books, and a note containing `<b>hi</b>`; open `index.html#d=<payload>`.
- [ ] **Step 3: Verify in the preview** (add a `.claude/launch.json` static server entry if none exists): only the Songs, Movies, and Games shelves render; Shows and Books leave no heading or gap; the note shows literal `<b>hi</b>`; each card opens its source in a new tab; the theme toggle flips and survives reload; the logo sits bottom-right; `#d=abc` shows the incomplete-link state. Screenshot light and dark.
- [ ] **Step 4: Run** `node --test apps/favourite-things/tests/` and `node scripts/sync-logo.mjs --check`; both pass.
- [ ] **Step 5: Commit.**

### Task 6: Editor

**Files:**
- Create: `apps/favourite-things/js/editor.mjs`, `apps/favourite-things/js/addDialog.mjs`
- Modify: `apps/favourite-things/js/main.mjs`, `apps/favourite-things/css/style.css`

**Interfaces:**
- Consumes: `loadDraft`, `saveDraft` (Task 4); `encodeList` (Task 1); `lookupSpotify`, `lookupSteam`, `screenProvider`, `searchBooks`, `LookupError` (Task 3); `KINDS`, `KIND_LABELS`, `headerTitle`, `compactImage` (Task 2); `renderCard` (Task 5, extended with `{editable:true, onChange, onRemove, onMove}`).
- Produces: `renderEditor(root, list, {onChange})`; `openAddDialog(kind) -> Promise<Item|null>` (native `<dialog>`).

Behaviour:
- Header fields: Name, Year (number), Title override (placeholder shows the live default from `headerTitle`), Intro. The hero above them previews `headerTitle(list)` live.
- Every kind shows a shelf, empty or not, each ending in an "Add {singular}" tile ("Add song", "Add movie", "Add show", "Add game", "Add book").
- Add dialog: songs and games show a paste field ("Paste a Spotify link" / "Paste a Steam store link"); movies, shows, and books show a search field (300 ms debounce, minimum 2 characters) with result rows of thumbnail, title, and sub. Errors show inline by `LookupError.code`: `unsupported-link` "Paste the full link from the Spotify app or open.spotify.com" (Steam: "Paste a link from store.steampowered.com"), `not-found` "Couldn't find that one. Check the link and try again.", `network` "Couldn't reach the service. Check your connection and try again." The dialog stays open after an error.
- Editable cards: title, sub, and note inputs (note `maxlength="500"`), move left and right buttons, remove button with no confirm (Undo toast for 5 seconds restores it).
- Every change calls `saveDraft`; a `false` return shows once "Changes can't be saved in this browser. Your list still works until you close the tab."
- Share: with zero items, show "Add something first, then you can share your list."; otherwise build `location.origin + location.pathname + '#d=' + await encodeList(list)`, copy it (`navigator.clipboard.writeText`, falling back to a selected read-only field), toast "Link copied", and if longer than 4,000 characters show "This link is long. Some chat apps cut long links, so try it before sending." Preview opens the link in a new tab.

- [ ] **Step 1: Build** the editor and dialog.
- [ ] **Step 2: Verify in the preview:** add one item of each kind through the real sources (Spotify `https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC`, Steam `https://store.steampowered.com/app/620/Portal_2/`, search "Dune" for movie, "Severance" for show, "Dune" for book); edit a title and a note; reload and confirm the draft returns; paste `https://spotify.link/x` and confirm the inline message; Share, open the copied link, and confirm the viewer matches and the editor draft in the other tab is unchanged; open the shared link, click Create your own, and confirm your own draft loads.
- [ ] **Step 3: Verify offline behaviour:** with the network blocked in the preview (or a failing fetch stub), the search shows the network message and the editor remains usable.
- [ ] **Step 4: Run** `node --test apps/favourite-things/tests/`, `node --test scripts/*.test.mjs`, `node scripts/build-directory.mjs`, `node scripts/sync-logo.mjs --check`; all pass.
- [ ] **Step 5: Commit.**

---

## Amendment: Wikipedia replaces iTunes (2026-12-21)

iTunes Search now returns no movies and almost no TV shows (verified during Task 3), so movie and show search uses the Wikipedia API instead, as approved by the requester. Where this amendment and the tasks above disagree, the amendment wins.

- **Data model:** movie and show `id` is the Wikipedia `pageid` (digits, unchanged pattern).
- **Task 2 image keys:** movie and show `img` is `u:<path>` from `https://upload.wikimedia.org/wikipedia/<path>` or `t:<path>` from `https://thumb.wikimedia.org/wikipedia/<path>`, query string dropped. Keys match `/^[ut]:[A-Za-z0-9._\/%()~-]+$/` and never contain `..`. `imageFor` rebuilds the matching host URL. The iTunes artwork test is replaced by a Wikipedia round-trip test plus a rejected-host test.
- **Task 3 source:** `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=<term> film` (movies) or `<term> TV series` (shows) `&gsrlimit=12&prop=pageimages|description&piprop=thumbnail&pithumbsize=500&pilicense=any`. Sort pages by `index`. Movies keep descriptions matching `/\bfilm\b/i` and not `/filmmaker|soundtrack/i`; shows keep `/(television|TV) (series|miniseries|show)|miniseries/i` and not `/episode|season of|soundtrack/i`. Title drops a trailing parenthesised qualifier containing film, series, or miniseries. `sub` is the first 4-digit year in the description, else in the original title. Image from `thumbnail.source`. Keep the first 8. A response with no `query` key resolves `[]`.
- **Task 3 mapper:** `mapItunes(json, kind)` becomes `mapWikipedia(json, kind)`, tested by `mapWikipedia filters by kind and cleans titles`.

## Amendment: optional ranked order (2026-12-21)

Added at the requester's ask after Task 6. `List` gains `ranked: boolean` (default `false`; `sanitizeList` keeps only a real `true`; wire key `r: 1`, omitted when off). `renderCard(item, rank)` and the editor's cards show a `#n` badge numbered per category when `ranked` is on. The editor has a "Show as ranked" checkbox. Tests: `ranked flag round trips and is omitted when off`, `ranked is true only for a real boolean true`.
