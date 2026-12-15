<!-- Created by Claude (claude-opus-5-5) -->
<!-- Date: 2026-11-10 -->

# Plan: Stroke Plotter Photo Capture

| Field | Value |
|---|---|
| Status | Approved |
| Created | 2026-11-10 |
| Updated | 2026-11-10 |
| Proficiency | 6/10 |
| Engine | Plain HTML / JavaScript (single `index.html`) |
| Revisions | 0 (latest: none) |
| Summary | Adds a Capture tab that turns a photo of characters handwritten on plain paper into per-glyph ink guides, which Draw shows in place of the font letter and Auto trace can trace. |

## Revision Log

| ID | Date | Type | Change |
|---|---|---|---|
| (empty until first amendment) | | | |

---

## Overview

The only guide in the Draw tab is the loaded font, drawn faded with `fillText`. When that font has no digit or symbol, the browser silently falls back to a system font for the guide, and `advance()` measures the fallback's width, so exported spacing is wrong. This plan lets the user write the missing characters by hand on any paper (no printed template), photograph the sheet, and import it. On a new Capture tab the user draws one baseline line per written row, boxes a handwritten reference `x` to set the scale against the font's x-height, then picks glyphs in a grid and drags a box around each character. Each box is levelled to its row, thresholded to ink, and saved with the project as a small PNG placed in em units. Draw shows that ink as the glyph's guide, Auto trace runs on it, and each inked glyph gets a default advance width from the font's average side bearings, adjustable by dragging the advance guide. The glyph set stays as it is (`GLYPHS`).

## Architecture

```mermaid
classDiagram
    class CaptureTab { grid selection; mode: rows | reference | box; threshold slider; zoom/pan }
    class PhotoSheet { image (memory only); rows: baseline lines; xHeightPx; boxes per glyph }
    class InkCutter { level to row; crop; Otsu + slider; speck removal -> mask PNG + em box }
    class InkGuide { S.inks[ch]: src, x, y, w, h (em); wins over font guide }
    class AdvanceOverride { S.advances[ch]; default from font's avg lowercase bearings; drag in Draw }
    class TraceCore { mask -> strokes }
    class Project { S.glyphs; S.inks; S.advances; save/restore/JSON }
    CaptureTab --> PhotoSheet
    CaptureTab --> InkCutter
    InkCutter --> InkGuide
    InkGuide --> Project
    AdvanceOverride --> Project
    TraceCore ..> InkGuide : mask source
    TraceCore ..> Font : mask source (today)
```

## Key Flows

### Capture modes

```mermaid
stateDiagram-v2
    [*] --> NoPhoto
    NoPhoto --> Rows: Load photo / drop image
    Rows --> Rows: click 2 points = add row baseline
    Rows --> Reference: Set scale
    Reference --> Box: drag box round x (ink top to baseline = x-height)
    Box --> Box: drag box -> cut ink, next empty glyph
    Box --> Rows: Add row
    Box --> Reference: Reset scale
    Rows --> NoPhoto: Load another photo (rows, scale, boxes cleared; inks kept)
```

Boxing is blocked until at least one row and the scale exist, with a hint in the stage bar.

### Box to ink to strokes

```mermaid
sequenceDiagram
    participant U as You
    participant CT as CaptureTab
    participant IC as InkCutter
    participant P as Project (S)
    participant D as Draw tab
    U->>CT: drag box (glyph "7" selected)
    CT->>CT: nearest row line under box
    CT->>IC: cut(photo, box, row, scale, threshold)
    IC->>IC: rotate by row angle, crop, Otsu, drop specks
    IC-->>CT: { src PNG, x, y, w, h in em }
    CT->>P: S.inks["7"] = ink; default S.advances["7"]
    CT->>P: changed()
    CT->>CT: select next glyph with no ink
    U->>D: open "7" in Draw
    D->>P: draw ink faded instead of fillText
    U->>D: Auto trace
    D->>D: traceMask(ink mask) -> strokes
```

Settled interaction rules:

- Boxes stay editable while the photo is loaded: click to select, drag body or edges, and the ink re-cuts live. The threshold slider and Delete act on the selected box.
- Capture edits do not go on the Draw undo stack; re-dragging a box replaces its ink.
- Ink can be captured for any glyph, letters included; ink replaces the font letter as that glyph's guide until **Remove ink**.
- Auto trace uses the ink when present, else the font, and its toast says which.
- Dragging the right advance guide in Draw sets `S.advances[ch]` and is undoable.

## Components

Shared conventions: em units, origin at the glyph's pen position on the baseline, y down. Masks use `P = 360` px per em, the resolution `autoTrace()` already uses, so its spur and RDP tolerances apply to ink unchanged.

### CaptureTab and PhotoSheet

Responsibility: load the photo, collect row baselines, the reference scale and one box per glyph; drive cutting.
Owns: `sheet` (memory only; the photo is too large for localStorage).
Pattern: none (mode string with a switch in the pointer handlers, like Draw).

Stub:
```js
const sheet = { img: null, rows: [], xHeightPx: 0, boxes: {}, sel: null, mode: 'rows' }; // boxes[ch] = { x0, y0, x1, y1 (photo px), t: null | 0..255 }
function setMode(mode) {}          // gains 'capture'; keydown handler skips Draw shortcuts unless mode is 'draw'
async function loadPhoto(file) {}  // createImageBitmap; resets rows, scale and boxes; inks kept; rejects non-images with a toast
function drawCapture() {}          // photo, row lines, reference box, glyph boxes labelled with their char, selected box handles
function addRowPoint(px, py) {}    // second click closes a row line; rows sorted by mean y
function setReference(box) {}      // threshold box, xHeightPx = row baseline y - ink top (levelled); rejects if no ink or no row
function onBoxDrag(box, ch) {}     // new or edited box -> cutInk -> S.inks[ch], default S.advances[ch], changed(); a new box selects the next glyph without ink
```

### InkCutter

Responsibility: turn one box of the photo into a levelled, trimmed ink mask placed in em units.
Owns: nothing.

Stub:
```js
function nearestRow(box) {}                   // row whose line, at the box's centre x, is closest to the box bottom; null if no rows
function cutInk(img, box, row, emPerPx, t) {} // inverse-rotate about the row start, resample at P px/em; luminance; t ?? otsu(hist); drop components under 30 px; trim to ink bbox + 2 px
                                              // -> { src: PNG data URL (black on transparent), x: lsb, y: top (em, negative above baseline), w, h, inkW } | null when empty
function otsu(hist) {}                        // 256-bin histogram -> threshold maximising between-class variance
```

`emPerPx = fontXHeightEm / sheet.xHeightPx`, where `fontXHeightEm = measureText('x').actualBoundingBoxAscent / 100` (fallback 0.5).

### InkGuide

Responsibility: show a glyph's ink in Draw in place of the font letter.
Owns: `S.inks` (persisted) and `inkImg` (decoded Image cache).

Stub:
```js
// S.inks[ch] = { src, x, y, w, h }; inkImg[ch] filled on restore and capture, onload -> draw()
function inkFor(ch) {}     // decoded image or null (still loading or no ink)
// draw(): when inkFor(S.glyph) exists, drawImage at (tx + x*s, ty + y*s, w*s, h*s) at the guide alpha instead of fillText
// resetView(): fit to the ink box when present
function removeInk(ch) {}  // delete S.inks[ch], and S.advances[ch] only if it still equals the ink default; changed()
```

### AdvanceOverride

Responsibility: give inked glyphs a sensible width and let the user adjust any glyph's width.
Owns: `S.advances` (persisted).

Stub:
```js
function fontBearings() {} // mean lsb (-actualBoundingBoxLeft) and rsb (width - actualBoundingBoxRight) over a-z the font draws; fallback 0.05 em each; cached per S.family
// default for an inked glyph: S.advances[ch] = lsb + inkW + rsb, with ink.x = lsb
// advance(ch): S.advances[ch] ?? measureText width (unchanged otherwise), so Write and buildFont() pick it up
// Draw pointerdown: within HIT_PX of the advance line and no point hit -> drag sets S.advances[ch] (min 0); pushUndo also saves the advance
```

### TraceCore

Responsibility: trace strokes from any mask.
Owns: nothing.

Stub:
```js
function fontMask(ch) {}                     // today's rasterize step of autoTrace -> { sk, W, H, ox, oy }
async function inkMask(ch) {}                // ink image into a canvas at P px/em, alpha > 127 -> { sk, W, H, ox, oy }
function traceMask({ sk, W, H, ox, oy }) {}  // today's thin, walk, prune and RDP, unchanged -> strokes in em
// autoTrace(ch): ink ? traceMask(await inkMask(ch)) : traceMask(fontMask(ch))
```

### Project

Responsibility: persist the new data alongside strokes.

Stub:
```js
// projectData() adds inks and advances; applyProject() reads them (absent in older saves -> {}); persist() toasts when localStorage is full
```

## Patterns Applied

| Pattern | Where | Why |
|---|---|---|
| Two mask sources, one tracer | `fontMask` / `inkMask` -> `traceMask` | Auto trace stays one algorithm whatever the guide |

## Open Questions

- [x] Step 1 picks the Capture tab layout and confirms the palette. (Layout A, stage left and one right rail; P1 kept, blue rows and scale box, orange selected box.)
- [ ] The 30 px speck cutoff and 2 px trim pad are first guesses; tune on a real phone photo in step 7.

## Steps

Execution: Implement the steps in `#` order in one session, started on opus.

| # | Step | Files | Depends on |
|---|---|---|---|
| 1 | Capture tab layout pick (3 grayscale mockups), then palette check against P1 warm paper | none | none |
| 2 | TraceCore split: `fontMask`, `traceMask`, `autoTrace` rewired; behaviour unchanged | `apps/stroke-plotter/index.html` | none |
| 3 | Project data: `S.inks`, `S.advances`, `advance()` override, `fontBearings`, save/restore/JSON, quota toast | `apps/stroke-plotter/index.html` | none |
| 4 | InkCutter: `nearestRow`, `otsu`, `cutInk` (rotate, resample, threshold, specks, trim) | `apps/stroke-plotter/index.html` | none |
| 5 | Capture tab UI: `setMode('capture')`, `loadPhoto`, rows/scale/box modes, box edit handles, threshold slider, grid auto-advance | `apps/stroke-plotter/index.html` | 1, 3, 4 |
| 6 | Draw integration: ink guide in `draw()`/`resetView()`, `inkMask`, Remove ink, advance-guide drag with undo | `apps/stroke-plotter/index.html` | 2, 3 |
| 7 | README Capture section; `node scripts/sync-logo.mjs --check`; browser check with a test photo | `apps/stroke-plotter/README.md` | 5, 6 |

## Implementation Notes

- Resample by inverse mapping: for each output pixel in levelled em space, rotate back about the row start and sample the photo (bilinear on luminance), so no pixels are lost at the crop corners.
- Ink stored as black on transparent keeps `inkMask` identical to `fontMask` (alpha > 127).
- The `keydown` handler currently returns only for `write`; it must also return for `capture`, or `0`, `[`, `]` and Delete fire Draw actions.
- `inkImg` decodes asynchronously; `draw()` falls back to the font letter until the image loads, then redraws.
- Phone photos can be 12 MP; draw the photo scaled with the view transform and never call `getImageData` on the full image, only on the resampled box.
