<!-- Created by Claude (claude-opus-5-5) -->
<!-- Date: 2026-10-26 -->

# Stroke Plotter

Builds single-stroke versions of an outline font's letters for pen plotters such as a Cricut in Pen (Draw) mode. A normal font stores each letter as a filled outline, so a pen traces both edges of every stroke and draws hollow letters. Here you place the centerline of each stroke yourself, in pen order, over a faded copy of the real glyph, and the app smooths those points into curves and exports SVG in millimetres.

One static page (`index.html`), no build step and no server. The font, the strokes and the settings never leave the browser.

## Run

Open `index.html` directly from disk, or serve the folder:

```bash
npx serve .
```

## Workflow

1. **Load font** (or drop an `.otf`, `.ttf`, `.woff` or `.woff2` file on the canvas). Until then the page shows Georgia with auto-traced example strokes for `a`, `b` and `c`.
2. Pick a glyph in the grid. A dot marks glyphs that already have strokes.
3. Click points along a stroke in the order the pen should travel. Press **N** wherever the pen lifts to start the next stroke. Use **Closed loop** for strokes that end where they began, such as `o`.
4. Optionally press **Auto trace** first to seed the glyph with machine-made strokes, then fix them.
   - For characters the font lacks (or any you would rather draw from your own hand), write them on paper, photograph the sheet and box each one on the **Capture** tab. See [Capture tab](#capture-tab).
5. Switch to the **Write** tab to set a page and margins, type a body of text and export it as one SVG. In Design Space, upload the SVG and set the layer operation to Pen. See [Write tab](#write-tab).
6. Or click **Export font (.otf)** under **Single-line font** to get a font you can type with. Install it in Windows (right-click the file, Install), restart Design Space, pick it under System fonts, and set the text layer's operation to Pen.

### Controls

| Input | Action |
|-------|--------|
| Click | Add a point to the end of the selected stroke |
| Drag a point | Move it |
| Ctrl+click on the curve (Cmd on macOS) | Insert a point between its neighbours on the selected stroke |
| Shift+click a point | Delete it |
| Alt+click a point | Toggle a sharp corner |
| Drag the right dashed guide | Set this glyph's advance width (undoable) |
| Delete or Backspace | Remove the last point of the selected stroke |
| N or Enter | New stroke |
| C | Toggle closed loop |
| Ctrl+Z | Undo (200 steps, per edit) |
| [ and ] | Previous and next glyph |
| Mouse wheel | Zoom at the cursor |
| Space+drag or middle drag | Pan |
| 0 | Fit the glyph to the canvas |

## How it works

### Font rendering

The loaded file is registered with the browser through the `FontFace` API and drawn with canvas `fillText`, so no font-parsing library is needed. Advance widths come from `measureText`, measured at 100 px and divided by 100 to get em units, unless the glyph has its own advance (set by dragging the right guide, or by capturing ink). The Write tab and font export use the same advance. The view fits the glyph's ink box (`actualBoundingBox*`) plus its advance width to about 70% of the canvas. Dashed guides mark the baseline and the advance width.

### Coordinates

Every point is stored as `[x, y, corner]` in em units: the origin is the glyph's pen position on the baseline, `x` grows right, `y` grows down (the canvas and SVG direction), and `corner` is `1` for a sharp point. Em units keep the strokes independent of zoom, canvas size and export size. The screen transform is `screen = origin + em * scale`, where scale is the font size in pixels.

### Smoothing

Each stroke is drawn as one cubic Bezier per pair of neighbouring points, using Catmull-Rom tangents:

- The tangent at point `i` is `(p[i+1] - p[i-1]) * k`, with `k = smoothing / 3`. The default smoothing of 0.5 gives `k = 1/6`, standard Catmull-Rom. Smoothing 0 gives straight lines.
- The control points of the segment from `a` to `b` are `a + tangent(a)` and `b - tangent(b)`.
- Open strokes repeat their end points as the missing neighbours. Closed strokes wrap around, and the path ends with `Z`.
- A corner point gets a zero tangent, so the curve meets it at an angle.

The canvas and the exported SVG use the same `segments()` function, so the export matches what you see.

### Auto trace

**Auto trace** builds a starting set of strokes from the glyph:

1. Render the glyph at 360 px on an offscreen canvas and threshold alpha into a pixel mask. A glyph with captured ink uses the ink image at the same 360 px per em instead, and the message after tracing says which source it used.
2. Thin the mask to a one-pixel skeleton with Zhang-Suen thinning.
3. Classify skeleton pixels by their crossing number (the count of empty-to-filled transitions around the 8 neighbours): 1 is an endpoint, 2 is part of a line (staircase corners included), 3 or more is a junction.
4. Walk the skeleton from endpoints and junctions into polylines, then pick up any closed loops that touch no junction.
5. Prune spurs: branches running from a free end to a junction that are shorter than 1.2 times the estimated stroke width (filled pixels divided by skeleton pixels). Thinning leaves these at corners and stroke ends. Repeat up to 4 times.
6. Simplify each polyline with Ramer-Douglas-Peucker (tolerance 0.8% of the render size). A loop whose ends meet is split at its farthest point first, then marked closed.

Known limits: thinning shortens each free stroke end by about half the stroke width, and short real strokes can be pruned as spurs. Where strokes cross, the centerline bends toward the junction. Auto trace output is meant to be edited.

### Export

**Export glyph SVG** writes the selected glyph alone at a 25 mm em, named after its hex code point (for example `glyph_61.svg` for `a`), with `width` and `height` in `mm`. Strokes are open paths with `fill="none"`, a black stroke, and round caps and joins.

### Write tab

The **Write** tab typesets a body of text onto a page, the same job as the Python `text_to_svg.py` tool from the Alex2024SingleLine handoff, with the page and spacing controls on screen.

- **Letters from**: the current project's strokes (the default), or a single-line OTF loaded with **Load single-line OTF** (or dropped on the page). Each contour of a loaded font that runs forward and then back over itself is cut to its forward half, so the pen draws each line once. Contours with no return trace are kept as closed shapes, and a message warns when a font has outline letters. Loaded strokes are refit with the font tolerance. The loaded font is held in memory only, so load it again after a reload.
- **Page**: Letter, A4, 4 x 6 card or custom width and height, four margins, letter size (the em) and pen width, in inches or millimetres. Switching units converts every value so the physical size stays the same.
- **Text** (left column) wraps at the right margin; line breaks you type are kept, and runs of spaces count as one gap. A word wider than the text box breaks between letters. Text that reaches the bottom margin continues on a new page, up to 50 pages; the page switcher under the preview steps through them. Past 50 pages the rest is cut, the bottom margin is tinted, and a message names the first word left out. Characters missing from the source advance by a space and are listed.
- **Spacing**: letter spacing and word spacing are in font units (1000 = the letter size), added to each advance and to the space width. Line spacing multiplies the font's ascender-plus-descender height. Line start offset (0 to 2000 font units) indents each line by its own random amount, capped so one letter still fits. Every dial is a min/max slider with two handles; each letter, word gap and line draws its own random value between them, and with both handles together the value is fixed.
- **Words**: word height offset (-400 to 400 font units, positive raises) and letter rotation (-45 to 45 degrees) are min/max dials drawn once per word, so every letter in a word shares the same shift and the same angle. Each letter turns about the centre of its own strokes and keeps its place in the line.
- **Mutation** (0 to 1) varies each letter instance separately, so repeated letters come out different: both ends of every open stroke are trimmed or extended along the path by up to 15% of its length, and every stroke turns by up to 8 degrees about the centre of its box, scaled by the dial.
- **Seed** makes the randomness repeatable: the same text, settings and seed always give the same page, and the preview always matches the export. **Re-roll** picks a new seed. Letter spacing, word gaps, lines and shapes use separate random streams, so changing one dial does not reshuffle the others.
- **Kerning**: **Add pair** adds a row with two characters and a slider from -200 to 200 font units; negative pulls the second letter closer. Pairs may include a space.
- **Character height**: **Add character** adds a row with one character and a slider from -200 to 200 font units that raises (positive) or lowers (negative) that character wherever it appears, on top of the word height offset.

**Export SVG** (top bar) asks for a file name, suggesting a file-safe name made from the first four words of the text, and writes one SVG per page (`name.svg`, or `name-p1.svg`, `name-p2.svg` and so on for several pages) the way `text_to_svg.py` does: every stroke is a subpath of one `<path>` element so Design Space imports the page as one layer, with `fill="none"`, a black stroke at the pen width and round caps. The SVG `width` and `height` are the page size in the chosen unit and the viewBox is the page in that unit, so the file imports at real size with the margins kept as blank space.

Pen width only affects the preview and the SVG stroke. The plotter draws with whichever pen is loaded.

### Capture tab

The **Capture** tab turns a photo of characters handwritten on plain paper into per-glyph ink guides. No printed template is needed.

1. **Load photo** (or drop a JPEG or PNG on the canvas). The photo stays in memory only; loading another one clears its rows, scale and boxes but keeps every ink already cut.
2. **Rows**: click two points along the baseline of each written row. Rows may slope; each box is levelled to its row. Shift+click a row line to delete it.
3. **Scale**: drag a box around a handwritten `x`. Its height from the row's baseline to the top of its ink is matched to the font's x-height, which sets the size of everything you capture.
4. **Box**: pick a glyph in the grid and drag a box around that character. The box is cut into ink right away and the grid moves on to the next glyph with no ink. Boxing needs at least one row and the scale.

Boxes stay editable while the photo is loaded: click one to select its glyph, drag its body to move it or an edge to resize it, and the ink re-cuts as you drag. **Threshold** sets how dark a pixel must be to count as ink for the selected box; **Auto threshold** returns to the automatic value (Otsu's method). A box with no clear ink (the two tones differ by less than 50 levels) gives no ink. **Delete box** (or Delete) removes the box and its ink. Capture edits are not on the Draw undo stack.

Each cut maps the box into the row's levelled frame at 360 px per em with bilinear sampling, thresholds it, drops specks under 30 pixels, trims to the ink plus 2 pixels and stores it as a black-on-transparent PNG placed in em units. Ink sits on the baseline where it was written, and its left edge sits at the font's mean left side bearing (over the a to z it draws). The glyph's advance defaults to that bearing plus the ink width plus the mean right side bearing; drag the right guide in Draw to change it.

In Draw, the ink replaces the font letter as the glyph's faded guide and **Auto trace** traces it. **Remove ink** brings the font letter back and drops the default advance (an advance you set by hand stays).

### Single-line font export

Font formats store only closed outlines, and Design Space's Writing style is limited to Cricut's own hosted fonts. **Export font (.otf)** works around both: each stroke becomes a zero-area contour that runs along the smoothed curve and then back over the same curve to its start. A plotter in Pen mode traces the outline, which is the stroke drawn twice, so lines come out slightly darker than a single pass. Because the contours enclose no area, the letters can look faint or empty on the Design Space canvas while still drawing correctly.

Font construction uses [opentype.js](https://github.com/opentypejs/opentype.js) 1.3.4, loaded from jsDelivr, so this button needs a network connection on first load. The font uses 1000 units per em, with ascender and descender taken from the loaded font's `fontBoundingBox*` metrics. Every glyph keeps the source font's advance width (or its own advance, when set), and a space glyph is always included. Before export, each stroke is refit to fewer cubic segments: it is split where it turns more sharply than 25 degrees, sampled densely, and fitted (Schneider's least-squares method) within the **Refit** tolerance, 2 font units by default (0 exports the strokes unchanged). Each glyph's left side bearing is set to the left edge of its outline, so apps that read the `hmtx` table space letters consistently. Glyphs with no strokes are left out, and a message says how many. Letters keep their own glyph names; every other character is named `uniXXXX`.

The family name defaults to the loaded font's file name with any `Regular` suffix removed, plus `Single Line` (for example `Alex2024 Single Line`), so it installs next to the original without replacing it. The style is always `Regular`. Windows and Design Space cache fonts by name, so before installing an updated export, uninstall the old one and restart Design Space, or give the new export a different name.

### Storage

The project autosaves to `localStorage` under `stroke-plotter:<font file name>`, 300 ms after the last change, so each font keeps its own strokes. The saved fields are `glyphs` (a map from character to `{ pts, closed }` strokes), `inks` (a map from character to `{ src, x, y, w, h, inkW }`, the captured PNG as a data URL and its box in em), `advances` (a map from character to advance width in em), `smooth`, `emMM` and `penMM` (glyph SVG size), `exportName` (the font name typed under Single-line font, empty for the default), `fontTol` (refit tolerance) and `write` (every Write tab setting, including text, seed, kerning pairs and character heights; saves from before the min/max dials and kerning sliders are converted on load). The open tab is remembered separately under `stroke-plotter:mode`. The font file itself is not stored, so load it again after a reload. Inks take a few kilobytes each; if the browser's storage fills up, a message says so and **Save project** keeps the work.

**Save project** downloads the same data as JSON with a `font` field added. **Open project** (or dropping a `.json` on the canvas) loads it. If the file was saved with a different font, a message says to load that font so the guides line up.
