<!-- Created by Claude (claude-opus-5-5) -->
<!-- Date: 2026-10-13 -->

# Jam Roulette

Spin slot-machine reels for a game jam prompt: Mechanic, Art Style, Input, Character, Setting and a Lospec colour palette. Lock a reel to keep it on the next spin, toggle reels on or off, copy the result as a written prompt (palette as hex codes) or an elevator-pitch description, and copy a link that reproduces the result. Static HTML, CSS and JS; settings live in `localStorage`, the result lives in the URL hash.

## Run

ES modules need http, so serve the folder:

```bash
npx --yes http-server . -p 8082 -c-1
```

## Files

| File | What it holds |
|---|---|
| `index.html` | Page shell: reel toggles, reel grid, prompt box, Spin, Copy link, colour slider |
| `css/style.css` | Theme tokens on `:root` (Color Hunt palette) and all styles |
| `js/main.js` | Spin animation, locks, toggles, prompt and description text (`buildPrompt()`, `buildPitch()`), share link, `localStorage` |
| `js/embed.js` | Builds and reads embed links |
| `js/embedDialog.js` | The Embed pop-up |
| `js/reels.js` | Curated reel entries. Edit by hand |
| `js/links.js` | Steam or Wikipedia page per reference game. Generated |
| `js/palettes.js` | Lospec palettes. Generated |
| `tools/resolve-links.mjs` | Builds `js/links.js` |
| `tools/fetch-palettes.mjs` | Builds `js/palettes.js` |

`tools/` is not published.

## Embed

"Embed" opens a pop-up that makes a link to a spinner-only view of the reels in play, for Notion or an iframe. Locked reels are read-only there, spins are not saved, and "Spin yourself" opens the current result in the full app. The pop-up can also lock every reel, which hides Spin, and sets the colours. In Notion, type `/embed` and paste the link. The cards share the frame's height, so drag the block's edges to resize it. Anywhere else:

```html
<iframe src="https://<site>/jam-roulette/?embed=light#mechanic=&input=one-button-only&palette=&lock=input&max=16" width="100%" height="420" title="Jam Roulette"></iframe>
```

| Part | Meaning |
|---|---|
| `?embed=` | Colours: `light`, `dark` or `device` to match each viewer's device. Plain `?embed` is light |
| `<reel id>=<key>` | Shows the reel with that value. Leave the value empty to show "?" until the first spin. With no reel ids, every reel shows |
| `lock` | Comma-separated reel ids to make read-only. Ignored for a reel without a known value |
| `max` | Most colours a rolled palette can have, 2 to 64. Defaults to 16 |

Anyone can edit the link, so locks only hold inside the widget.

## Edit entries

Each entry in `js/reels.js` is `[name, ...referenceGames]`; references are optional. The URL key is the slugified name, so renaming an entry breaks share links that point at it (the reel just re-rolls).

After adding or renaming a reference game on any reel except Art Style, run:

```bash
node tools/resolve-links.mjs
```

It links each game to its Steam page on an exact title match. If it reports `MISSING`, or matches the wrong game, pin the URL in its `OVERRIDES` list (a Steam app page, else Wikipedia) and run it again. Generic titles can match an unrelated game, so check the developer of any new automatic match.

## Add a reel

Add an object to `REELS` in `js/reels.js`:

```js
{ id: "theme", label: "Theme", entries: [["Loss"], ["It's spreading"]] }
```

`id` is the URL key. Add `visual: true` to make its references open an image search instead of a game page. Toggles, locks, sharing and saving pick it up with no other changes.

## Palettes

```bash
node tools/fetch-palettes.mjs --top 200
```

Pulls the most-downloaded Lospec palettes of up to 64 colours (the slider's max) plus the `KEEP` list in the tool. Add a slug from a `lospec.com/palette-list/<slug>` URL to `KEEP` to force it in; leave existing slugs there so old share links keep working.
