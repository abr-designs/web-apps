<!-- Created by Claude (claude-opus-5-5) -->
<!-- Date: 2026-12-16 -->

# Plan: Painting Guides App

| Field | Value |
|---|---|
| Status | Approved |
| Created | 2026-12-16 |
| Updated | 2026-12-20 |
| Proficiency | 3/10 |
| Engine | Plain HTML / JavaScript / CSS (static, GitHub Pages) |
| Revisions | 7 (latest: U-007) |
| Summary | A web app at `apps/painting-guides/` that lists painting instruction sets on a front-page directory and opens each in a viewer with live Paint Rack brand conversion, per-step notes saved in cookies, and paint list export; sets are folders made by the reworked `painting-guide` skill. |

## Revision Log

| ID | Date | Type | Change |
|---|---|---|---|
| U-001 | 2026-12-16 | Update | Resolved the open questions: Paint Rack switches to `paint-match.js` in a later PR, Krieg images are pulled from the old Artifact's shared assets, and the old Artifact stays as is. |
| U-002 | 2026-12-16 | Update | Design gate settled: Studio palette for light, Grimdark for dark, with a light/dark toggle; directory uses layout A (top bar, cover card grid); the viewer keeps the skill template's layout. |
| U-003 | 2026-12-16 | Update | The viewer no longer shows paint ownership: no Owned or To buy badges, one list with no ownership or catalogue groups, no owned CSV column, and the swap dialog sorts by colour only. Which paints the user owns stays in Paint Rack. |
| U-004 | 2026-12-16 | Update | Paint list gains "Use your own paints": a template download with one line per guide paint in `set.json` order, and an import (paste or .txt) where line N swaps paint N set-wide through `notes.swaps`. Blank, "-" or unchanged lines keep the paint; `#` lines are comments; unreadable lines are skipped and shown. Paint chips also show Paint Rack's brand badges (logo or short name, from `PAINT_BRANDS`). |
| U-005 | 2026-12-20 | Update | `set.json` paints gain `pick` (the set's own choice for its suggested brand, ahead of automatic conversion) and `brand` (off-catalogue paints). Krieg's picks restore the old Artifact's Citadel choices, and the viewer marks paints from outside the chosen brand, for example "Citadel swap". `paint-rack-link.js` falls back to the published Paint Rack (`../../../warhammer-paint/`), so PR previews convert brands and show logos. |
| U-006 | 2026-12-20 | Update | Steps gain an optional `techniques` list, shown as chips under the step title in phases and Paint mode. Ids, labels and tooltips live in `techniques.js`; `build-sets.mjs` rejects unknown ids. |
| U-007 | 2026-12-20 | Update | DIY paint recipes (rust, washes, terrain): own file type `recipes/<slug>/recipe.json` and page `recipe.html`, listed by category on the directory. A set's paint links one with `recipe`, and a recipe can use another as an ingredient. Alternative considered: recipes as ordinary sets with a category, dropped because household ingredients would have to pose as paints and land in paint lists and exports. Pages show ingredients as written, without conversion, notes or Paint mode. |

---

## Overview

The `painting-guide` skill currently turns a video transcript into a single claude.ai Artifact per guide, each carrying its own copy of the page code and palette. This plan moves guides into the web-apps site as one app, Painting Guides. Each guide becomes an instruction set: a folder under `apps/painting-guides/sets/<slug>/` holding `set.json` (phases, steps, paints, timecodes) and an `Images/` sub-folder. The front page reads `sets/index.json` and shows a card per set; clicking one opens the viewer, which renders the paint list, phases, steps and the Paint mode slideshow. All colours, fonts and button and text styles live in one `theme.css`, so restyling it restyles every set. Because every app on `abr-designs.github.io` shares one origin, the viewer loads Paint Rack's catalogue (`../warhammer-paint/paints.js`) and reads Paint Rack's saved data (`paint-rack-state-v1`) directly, to convert paints to a chosen brand live (U-003: ownership is left to Paint Rack). The user can add a note, change paint amounts and swap paints on any step, saved in one path-scoped cookie per set, and can copy or download the set's paint list for Paint Rack's "Paste a list". New sets are made in a Claude session by the reworked skill (transcript in, set folder out), with a local image prep page that resizes photos into the set's `Images/` folder. Krieg Combat Engineers is ported as the first set.

## Architecture

```mermaid
classDiagram
  direction LR
  class ThemeCss["theme.css"] {
    colour, font, spacing tokens
    button, chip, text, card styles
  }
  class DirectoryPage["index.html (Directory)"] {
    reads sets/index.json
    one card per set
  }
  class ViewerPage["set.html?set=slug (Viewer)"] {
    paint list, phases, steps
    Paint mode slideshow
    brand picker, swap dialog, notes
  }
  class SetData["sets/slug/set.json + Images/"] {
    phases, steps, timecodes
    original paints (catalogue id + name + hex)
    suggested brand, default amounts
  }
  class SetIndex["sets/index.json"] {
    slug, title, model, cover, counts
  }
  class PaintMatch["paint-match.js (browser + Node)"] {
    catalogue parsing, CIEDE2000
    same-type brand conversion
  }
  class PaintRackLink["paint-rack-link.js"] {
    loads ../warhammer-paint/paints.js
    reads paint-rack-state-v1
  }
  class NotesStore["notes-store.js (cookies)"] {
    one cookie per set, path-scoped
    brand, set swaps, step notes/amounts/swaps
  }
  class Exporter {
    paste list, TXT, CSV
  }
  class BuildSets["tools/build-sets.mjs"] {
    validates sets, writes index.json
    --check for CI
  }
  class ImagePrep["tools/image-prep.html"] {
    resize to 1600px WebP
    write into a set's Images/
  }
  class Skill["painting-guide skill (reworked)"] {
    transcript to phases and steps
    writes the set folder
  }
  DirectoryPage --> ThemeCss : styled by
  ViewerPage --> ThemeCss : styled by
  ImagePrep --> ThemeCss : styled by
  DirectoryPage --> SetIndex : reads
  ViewerPage --> SetData : reads
  ViewerPage --> PaintRackLink : uses
  PaintRackLink --> PaintMatch : uses
  ViewerPage --> NotesStore : uses
  ViewerPage --> Exporter : uses
  BuildSets --> SetData : validates
  BuildSets --> SetIndex : writes
  BuildSets --> PaintMatch : checks ids
  Skill --> PaintMatch : resolves paint names
  Skill --> BuildSets : runs
  Skill --> ImagePrep : hands off photos
```

Deployed files sit at the app root and in `sets/`. Everything in `tools/` is local only: the Pages build already strips `tools/` from each app (`STRIPPED_DIRS` in `scripts/build-directory.mjs`).

## Key Flows

### Opening a set

```mermaid
sequenceDiagram
  actor U as User
  participant D as Directory
  participant V as Viewer
  participant S as set.json
  participant PR as PaintRackLink
  participant N as NotesStore
  U->>D: open app
  D->>D: fetch sets/index.json, draw cards
  U->>V: click card (set.html?set=krieg-combat-engineers)
  V->>S: fetch sets/slug/set.json
  V->>PR: loadPaintRack()
  PR-->>V: catalog, or null
  V->>N: get()
  N-->>V: brand, swaps, step notes
  V->>V: resolve every paint, render paint list
```

### Resolving which paint a step shows

```mermaid
sequenceDiagram
  participant V as Viewer
  participant N as NotesStore
  participant PM as paint-match.js
  V->>N: step swap for this paint?
  alt step swap
    N-->>V: user's paint for this step
  else set-wide swap
    N-->>V: user's paint for every step
  else brand chosen (user's, else set's suggestedBrand)
    V->>PM: convert(original, brand, catalog)
    PM-->>V: closest same-type paint + deltaE + flag
  else no brand, or Paint Rack unavailable
    V-->>V: set's original paint (name + hex from set.json)
  end
```

Precedence: step swap, then set-wide swap, then brand conversion, then the original. "Show originals" in the brand picker means no brand.

### Editing a step

The user edits a step's note, an amount, or swaps a paint. The swap dialog lists catalogue paints (closest colour first) and asks "this step" or "every step". `NotesStore.update()` rewrites the set's cookie and returns its size. The size meter turns amber at 80% of the limit; an edit that would pass the limit is not saved and the user is told to trim notes.

### Exporting the paint list

`collectPaints()` resolves every paint on every step (after swaps and conversion), dedupes by catalogue id, and sorts by first use. The user copies it in Paint Rack's "Paste a list" format, or downloads TXT or CSV (name, brand, range, code, hex, steps).

### Making a new set

```mermaid
sequenceDiagram
  actor U as User
  participant C as Claude (skill)
  participant IP as image-prep.html
  participant B as build-sets.mjs
  U->>C: video URL + transcript, optional suggested brand
  C->>C: phases and steps, paint names to catalogue ids (paint-match)
  C->>C: write sets/slug/set.json
  C->>U: open tools/image-prep.html for this set
  U->>IP: pick set folder, paste or drop a photo per step + cover
  IP->>IP: resize to 1600px WebP, write Images/
  C->>B: node tools/build-sets.mjs (validate, rebuild index)
  C->>U: preview locally, then commit and PR
```

### Viewer modes

```mermaid
stateDiagram-v2
  [*] --> PaintList
  PaintList --> Phase : start / pick phase
  Phase --> Phase : next / previous
  Phase --> PaintList : paint list
  Phase --> PaintMode : Paint mode
  PaintList --> PaintMode : Paint mode
  PaintMode --> Phase : close (phase of current slide)
```

## Components

### theme.css

Responsibility: the single source of the app's look. Directory, viewer and image prep link it; no other file defines colours, fonts, button or text styles.
Owns: `:root` tokens (light, with dark under `prefers-color-scheme` and `[data-theme]`), base text styles, `.btn` variants, chips, cards, badges, swatch dots.
Pattern: design tokens, so one edit restyles every set.

Stub:
```css
:root { --bg; --surface; --text; --muted; --accent; --on-accent; --line; --accent-soft; --warn; --warn-soft; --font-display; --font-body; --font-mono; --radius; --space-1..5; }
/* base: body, h1-h4, a, :focus-visible */
/* components: .btn, .btn.primary, .chip, .dot, .badge, .badge.need, .card, .note, .meter */
```

### set.json (per set)

Responsibility: one instruction set's content. Written by the skill, read by the viewer and `build-sets.mjs`.
Owns: content only, no styling. Images are found by naming rule, never listed: `Images/cover.webp` and `Images/<phase>.<step>.webp` (for example `Images/2.3.webp`). A missing image shows the step's swatch card.

Stub:
```js
{
  title: "Krieg Combat Engineers",
  model: "Death Korps of Krieg",
  source: { credit, title, url, length, timecodes: true },   // or null for a written scheme
  suggestedBrand: "Vallejo",                                  // or null
  paints: {
    nuln:   { id: "citadel-shade-nuln-oil", name: "Nuln Oil", hex: "14100E", metal: false },
    dryad:  { id: "citadel-base-dryad-bark", name: "Dryad Bark", hex: "33312D", metal: false, pick: "vallejo-..." },   // optional pick: shown instead of the automatic conversion to suggestedBrand
    primer: { id: null, brand: "Citadel", name: "Grey spray primer", hex: "3D4B4D", metal: false, recipe: "..." }   // off-catalogue, brand optional; recipe (any paint): slug of a DIY recipe that can stand in
  },
  phases: [{
    short, title, summary, start, end,
    tips: [{ n, p, t }],
    steps: [{ title, area, techniques: ["shading"], paints: ["nuln"], mix: false, amounts: { nuln: "straight from pot" }, t, tips: [], note }]
  }]
}
```

### recipe.json (per recipe)

Responsibility: one DIY recipe's content. Written by the skill, read by `recipe.js` and `build-sets.mjs`.
Owns: content only. Optional photo at `Images/cover.webp`; without one the result colour shows.

Stub:
```js
{
  title, summary, hex,                 // hex: colour of the result
  category: "rust",                    // id from recipe-categories.js
  replaces: "Dirty Down Rust",         // optional
  source: { credit, title, url, length, timecodes: true },   // optional
  ingredients: [
    { name: "Sepia ink", id, hex, amount, note, optional: false },   // only name is required; id: catalogue paint
    { recipe: "other-recipe", amount, note, optional: true }
  ],
  make: [{ title, t, tips: [], note }],
  apply: [{ title, t, tips: [], note }],
  note
}
```

### paint-match.js

Responsibility: paint maths shared by the viewer, `build-sets.mjs` and the skill, so a conversion gives the same answer everywhere. An ES module with no DOM use, imported by the browser (`<script type="module">`) and by Node.
Owns: nothing stateful.

Methods:
- `parseCatalog(collections, custom) -> Paint[]`, mirrors Paint Rack's parsing so ids match its backups; custom paints keep their stored id.
- `paintType(paint) -> string`, "standard", "wash" or "contrast", prefixed "metallic " for metals.
- `deltaE(labA, labB) -> number`, CIEDE2000.
- `convert(paint, brand, catalog) -> { paint, deltaE, flag }`, closest paint of the same type in `brand`; flag `"none"` keeps the original when the brand has no paint of that type, `"weak"` when deltaE is over 10.
- `resolveName(text, catalog, fromBrand) -> { paint, guess } | null`, code, exact name, then edit distance 2 or less.
- `pasteLine(paint) -> string`, "70.965 Prussian Blue", or "Citadel Shade Nuln Oil" without a code.

Stub:
```js
export const WEAK_DELTA_E = 10;
export function parseCatalog(collections, custom = []) {}
export function paintType(paint) {}
export function deltaE(labA, labB) {}
export function convert(paint, brand, catalog) {}
export function resolveName(text, catalog, fromBrand = null) {}
export function pasteLine(paint) {}
```

### paint-rack-link.js

Responsibility: the only code that knows Paint Rack's file layout and storage key.
Owns: the loaded catalogue for the page's lifetime.
Pattern: Adapter, so a change in Paint Rack is fixed here alone.

Methods:
- `loadPaintRack() -> Promise<{ catalog, brands } | null>`, injects `../warhammer-paint/paints.js`, reads `localStorage["paint-rack-state-v1"]` in try/catch, resolves `null` when the catalogue fails to load (for example a PR preview without Paint Rack beside it).

Stub:
```js
const PAINT_RACK_BASE = "../warhammer-paint/";
const PAINT_RACK_KEY = "paint-rack-state-v1";
export async function loadPaintRack() {}
```

### notes-store.js

Responsibility: the user's per-set adjustments, saved in cookies.
Owns: one cookie per set, `pg-<slug>`, `Path=/web-apps/painting-guides/`, one-year expiry, `SameSite=Lax`, JSON value URI-encoded.

Methods:
- `createNotesStore(slug) -> NotesStore`.
- `get() -> SetNotes`, `{ brand, swaps: { paintKey: paintId }, steps: { "2.3": { note, amounts: { paintKey: text }, swaps: { paintKey: paintId } } } }`; empty object shape when there is no cookie or it fails to parse.
- `update(fn) -> { ok, bytes }`, applies `fn` to a copy, drops empty entries, and writes only when the encoded cookie fits `MAX_BYTES`; `ok: false` leaves the saved value untouched.
- `bytes() -> number`, size of the current encoded value, for the meter.

Stub:
```js
export const MAX_BYTES = 3800;   // under the ~4096 per-cookie limit, leaving room for name and attributes
export const WARN_RATIO = 0.8;
export function createNotesStore(slug) {
  return { get() {}, update(fn) {}, bytes() {} };
}
```

### Viewer (set.html + viewer.js)

Responsibility: render one set and handle the user's interactions.
Owns: current view (`paints`, a phase id, Paint mode slide), resolved paint cache, Paint mode wake lock.

Methods:
- `loadSet(slug) -> Promise<Set>`, fetches `sets/<slug>/set.json`; shows "Set not found" with a link back to the directory on failure.
- `resolvePaint(stepId, paintKey) -> { paint, source, deltaE, flag }`, the precedence above.
- `renderPaintList()`, `renderPhase(index)`, `renderBrandPicker()`.
- `openPaintMode()`, `closePaintMode()`, `paintModeStep(delta)`, ported from the skill's template (keys, swipe, wake lock, focus).
- `openSwapDialog(stepId, paintKey)`, paint picker then "this step" or "every step".
- `renderNotes(stepId)`, note box, amount inputs, size meter.
- `collectPaints() -> ResolvedPaint[]`, `toPasteList(list)`, `toCsv(list)`, `download(name, text, type)` (Exporter).

### Directory (index.html)

Responsibility: front page listing every set.
Methods:
- `loadIndex() -> Promise<SetSummary[]>`, fetches `sets/index.json`.
- `renderCards(list)`, cover image (swatch card of the set's paints when no cover), title, model, phase and step counts, source credit.

### tools/build-sets.mjs

Responsibility: validate every set and keep `sets/index.json` current. Local and CI only.
Methods:
- `validateSet(dir) -> { errors, warnings }`, schema checks (as the skill's `build.mjs` does today), catalogue ids exist in `paints.js`, every step paint key exists, and warnings for missing images or unused paints.
- `buildIndex(setsDir) -> SetSummary[]`, sorted by title.
- CLI: `node apps/painting-guides/tools/build-sets.mjs` writes the index; `--check` exits 1 when any set is invalid or the committed index differs.

### tools/image-prep.html

Responsibility: resize the user's photos and write them into a set's `Images/` folder.
Methods:
- `pickSetFolder()`, `showDirectoryPicker()` (Chrome or Edge), reads `set.json` to list the cover and every step.
- `prepImage(file) -> Blob`, 1600px longest side, WebP, JPEG where WebP encoding is unavailable (from the skill's `store.js` `shrink()`).
- `writeImage(dirHandle, id, blob)`, writes `Images/<id>.webp`. Never edits `set.json`.

### painting-guide skill (reworked)

Responsibility: make a new set from a transcript or written scheme.
Changes: intake and breakdown rules stay; output becomes `apps/painting-guides/sets/<slug>/set.json`; `paints.mjs` imports `paint-match.js` for name resolution and suggested-brand checks; the palette pick is removed (theme.css owns the look); `template.html`, `store.js`, `build.mjs` and `example-guide.json` are deleted, replaced by pointing at the Krieg set as the example.

## Patterns Applied

| Pattern | Where | Why |
|---|---|---|
| Design tokens | `theme.css` | one file restyles every page and set |
| Adapter | `paint-rack-link.js` | isolates the dependency on Paint Rack's file layout and storage key |
| Shared module | `paint-match.js` | one conversion implementation for browser, CI and skill |
| Generated index | `build-sets.mjs` + `--check` | static hosting cannot list folders; CI catches a stale index |

## Open Questions

None open. Decisions taken after the interview:

- Paint Rack keeps its own copy of the matching code for now; a follow-up PR switches it to import `paint-match.js`.
- Krieg's images are pulled from the old Artifact's shared assets (step 8); steps with no shared photo show swatch cards.
- The old Krieg Artifact (`WFFaFv34xg8shjCXzvS7kq`) stays published and unchanged.

## Steps

Execution: Implement the steps in `#` order in one session, started on opus.

| # | Step | Files | Depends on |
|---|---|---|---|
| 1 | Design gate: present 3 palettes, then 3 layouts (directory and viewer, logo bottom-right), wait for the user's pick at each | none | none |
| 2 | Write `paint-match.js` from its stub, lifting the logic from the skill's `paints.mjs`, with tests (ids match a Paint Rack backup, same-type conversion, weak and none flags) | `apps/painting-guides/paint-match.js`, `apps/painting-guides/tools/paint-match.test.mjs` | none |
| 3 | Write `theme.css` in the picked palette, `app.json`, and the directory `index.html`; run `node scripts/sync-logo.mjs` | `apps/painting-guides/theme.css`, `apps/painting-guides/app.json`, `apps/painting-guides/index.html`, `apps/painting-guides/logo/` | 1 |
| 4 | Write `build-sets.mjs` with tests; add `node --test apps/painting-guides/tools/*.test.mjs` and `build-sets.mjs --check` to the checks in `pages.yml` | `apps/painting-guides/tools/build-sets.mjs`, `apps/painting-guides/tools/build-sets.test.mjs`, `.github/workflows/pages.yml` | 2 |
| 5 | Write `paint-rack-link.js` and `notes-store.js` with tests (cookie path and expiry, size limit blocks the write, corrupt cookie reads as empty) | `apps/painting-guides/paint-rack-link.js`, `apps/painting-guides/notes-store.js`, `apps/painting-guides/tools/notes-store.test.mjs` | 2 |
| 6 | Build the viewer: paint list, phases, Paint mode (ported from the skill template), brand picker, swap dialog, notes and amounts with size meter, export | `apps/painting-guides/set.html`, `apps/painting-guides/viewer.js` | 1, 3, 5 |
| 7 | Build `image-prep.html` | `apps/painting-guides/tools/image-prep.html` | 3 |
| 8 | Port Krieg from its Artifact (`WFFaFv34xg8shjCXzvS7kq`) to `set.json`, with Citadel originals as catalogue ids and Vallejo as `suggestedBrand`; pull its shared photos (the db `photos` records map each asset to a step), resize to 1600px WebP and save as `Images/<id>.webp`; run `build-sets.mjs` | `apps/painting-guides/sets/krieg-combat-engineers/`, `apps/painting-guides/sets/index.json` | 2, 4, 7 |
| 9 | Rework the skill to write sets; delete `template.html`, `store.js`, `build.mjs`, `example-guide.json` | `.claude/skills/painting-guide/` | 2, 4, 7 |
| 10 | Verify: `node --test scripts/*.test.mjs`, app tool tests, `node scripts/build-directory.mjs`, `node scripts/sync-logo.mjs --check`, `build-sets.mjs --check`, then a browser pass of directory, viewer, brand switch, swap, notes limit, export and Paint mode | none | all |

## Implementation Notes

- Design (U-002): light tokens are Studio (bg `#F3F5F6`, surface `#FFFFFF`, text `#1E2428`, muted `#66717A`, accent `#1F7A72`, accent-soft `#DDF0EE`, line `#DCE2E6`, warn `#A9670E`, darkened from the mockup's `#C77D16` so "to buy" text passes 4.5:1 on white); dark tokens are Grimdark (bg `#16181B`, surface `#22262B`, text `#ECE6DA`, muted `#9A9488`, accent `#C9A24A`, accent-soft `#3A3222`, line `#343A41`, warn `#D9822B`). A toggle on every page sets `data-theme` and saves it in `localStorage`; with no saved choice the page follows `prefers-color-scheme`. The directory is a top bar (title, toggle) over a grid of cover cards. The viewer ports the skill's `template.html` layout as it stands, restyled through `theme.css` tokens.

- New app rules from `CLAUDE.md` apply: palette and layout gates (step 1), the two logo lines on every page including `set.html` and `tools/image-prep.html`, and `sync-logo.mjs` after creating the app.
- The skill's Artifact template inlined its logo CSS because Artifacts can't load stylesheets; in this app pages link `logo/logo.css` as every other app does.
- Viewer URLs use a query (`set.html?set=<slug>`) so the hash stays free for the current view (`#paints`, `#step2`), as in the skill's template.
- In a PR preview (`/web-apps/dev/pr-<n>/painting-guides/`), `../warhammer-paint/` may not exist, so `paint-rack-link.js` tries the published copy three folders up; if neither loads, the viewer degrades to originals without errors. The cookie `Path` won't match there, so notes don't save in previews; acceptable, and worth a note in the PR.
- Paint keys, phase and step ids are positional (`2.3`) as in the skill: image names and saved notes follow position, so the skill appends new phases and steps rather than inserting.
- `set.json` keeps each paint's name and hex beside its catalogue id so the viewer always has something to draw.
- Cookie budget: `MAX_BYTES` counts the encoded value only; keep keys short in the serialised form if real use approaches the limit.
- Notes cookie: `Path` is the page's own folder (derived from `location.pathname`) so local servers and Pages both work; the name counts toward the 3800-byte cap, and a write the browser drops reports not saved. "Done" ticks live in `localStorage` (`painting-guides-done-<slug>`) to keep the cookie for notes and swaps.
- Krieg port: the Artifact's `ref-step1` photo is step 1.1's image and the cover is a copy of step 5.8; step 6.5 has no photo. `.webp` files are plain git blobs (`.gitattributes` does not route them through LFS).
- Review pass: paint keys are limited to `[a-z0-9-]` by `build-sets.mjs`; the viewer also checks colours and links at render time, saves pending notes on `pagehide`, and the brand picker leaves out brands hidden in Paint Rack.
