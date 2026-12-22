---
name: painting-guide
description: Makes a miniature painting instruction set for the Painting Guides web app (apps/painting-guides) from a video tutorial (with its transcript) or a written scheme, with phases, paint steps, timecodes, a suggested paint brand and step photos, or a DIY paint recipe (rust effect, wash, terrain mix) that guides can link to. Use when the user wants a painting guide, a paint scheme turned into steps, a tutorial added to Painting Guides, a home-made paint, wash or dirt recipe, or mentions "painting guide", "paint guide", "instruction set" or "Paint mode".
---

<!-- Created by Claude (claude-opus-5-5) - 2026-10-25 -->
<!-- Updated by Claude (claude-opus-5-5) on 2026-12-16: writes sets for the Painting Guides app instead of building Artifacts. -->

# Painting guide

Each guide is an instruction set in the Painting Guides app: a folder `apps/painting-guides/sets/<slug>/` holding `set.json` and an `Images/` folder. The app's viewer renders every set the same way and converts paints to the user's chosen brand live, so Claude writes only data. The full example is `apps/painting-guides/sets/krieg-combat-engineers/set.json`.

Files (`<skill>` = this folder, `<app>` = `apps/painting-guides` in the web-apps repo):

- `<skill>/paints.mjs`: resolves paint names to Paint Rack catalogue ids and previews brand conversion, using `<app>/paint-match.js` (the same code the viewer runs).
- `<app>/tools/build-sets.mjs`: validates every set and recipe and rewrites `sets/index.json` and `recipes/index.json`. `--check` is what CI runs.
- `<app>/tools/image-prep.html`: local page that resizes the user's photos into a set's or recipe's `Images/` folder.

## 1. Intake

Ask one question at a time with AskUserQuestion, recommended option first. Skip what the user already gave.

1. **Source.** A video URL plus its transcript (ask the user to paste it or give a file; don't try to fetch it), or a written scheme. Without a video, set `source.timecodes` false and omit every `t`, `start` and `end`.
2. **Suggested brand.** The brand the viewer converts to by default (Citadel, Vallejo, Army Painter, AK), or none to show the source paints. The user can change it in the viewer.
3. **Slug and title.** Folder name: lowercase letters, digits and single dashes.

## 2. Breakdown

Read the transcript and split it into phases (a stretch of the video with one goal) and steps (one paint action on one area).

- Step: `title` (imperative, short), `area` (where on the model), `paints` (keys into `paints`, in order; `mix: true` for equal parts), optional `amounts` (`{ paintKey: "1 part" }`, `"Straight from the pot"`), `t` (seconds into the video), optional `techniques` (ids from `<app>/techniques.js`, main technique first; tag only what the source says or plainly shows, counting phase tips that apply to the step, and omit it when none fits), optional `tips` (short how-to lines) and `note` (`**bold**` allowed, nothing else).
- Phase: `short` (nav label), `title`, `summary` (one sentence), `start`/`end` in seconds, optional `tips` (`{n, p, t}`) that apply to the whole phase.
- Write everything in your own words. Summarize the creator's advice; never copy transcript sentences.
- Keep notes about technique. Leave out notes about a particular conversion: the viewer converts live, so a note naming a replacement paint goes stale.
- No em dashes anywhere in set text.

## 3. Paints

List every paint the source uses, as the source names it, then resolve them:

```bash
node <skill>/paints.mjs match --from Citadel --to Vallejo "Nuln Oil" "Stegadon Scale Green"
```

Use `--in <file>` for one name per line. Stdout is JSON; stderr is a readable table.

- Each paint entry in `set.json` is the source paint: `{ id, name, hex, metal }` with `id`, `name`, `hex` and `metal` copied from the result's `from`. A paint Paint Rack's catalogue lacks (a spray primer, a brand not in `paints.js`) gets `id: null` with a name and a 6-digit upper-case hex you estimate. It is never brand-converted, and the viewer's "Copy for Paint Rack" leaves it out.
- `pick` (optional): a catalogue id the viewer shows instead of the automatic conversion while the suggested brand is chosen. Use it to keep a source paint (its own `id`) or choose a specific replacement; a pick from another brand is marked in the list, for example "Citadel swap".
- `brand` (optional, `id: null` paints only): the brand name, so the paint gets its logo.
- `recipe` (optional, any paint): slug of a DIY recipe that can stand in for it. The viewer shows a "Make your own" link beside the paint.
- `guess: true` or `flag: "not found"`: confirm the paint with the user before using it.
- `--to` shows what the viewer will show for the suggested brand. Tell the user about any `weak match` or `no <brand> <type> paint` so they know which steps to check.

## 4. Write and check

1. Write `<app>/sets/<slug>/set.json` (shape: the Krieg set).
2. Run `node <app>/tools/build-sets.mjs`. Fix every `error:`. Warnings about missing images are expected until photos are added.
3. Photos: ask the user to serve the apps folder (`npx http-server apps -p 8088`) and open `http://localhost:8088/painting-guides/tools/image-prep.html` in Chrome or Edge, pick the set's folder, then click the cover or a step and paste (Ctrl+V), or drop a photo on it. Names are fixed: `Images/cover.webp` and `Images/<phase>.<step>.webp`. A step without a photo shows a swatch card.
4. Run `build-sets.mjs` again so the index picks up the cover, preview `http://localhost:8088/painting-guides/set.html?set=<slug>`, then commit and open a PR following the repo's merge steps in `CLAUDE.md`.

## DIY recipes

A home-made effect, wash or ground mix is `<app>/recipes/<slug>/recipe.json`. Example: `<app>/recipes/pencil-rust/recipe.json`. Intake and writing rules are the same as for a set (ask for the transcript, own words, no em dashes).

- Required: `title`, `summary` (one or two sentences), `category` (id from `<app>/recipe-categories.js`), `hex` (estimated colour of the dried result), `ingredients`, `make` and `apply`.
- Optional: `replaces` (the bought paint it stands in for), `source` (as in a set) and `note` (`**bold**` allowed).
- Ingredient: `name`, plus optional `amount`, `note`, `hex`, `optional: true`, and `id` when it is a catalogue paint (from `paints.mjs match`). Use `recipe: "<slug>"` instead of `name` when the ingredient is another recipe. When the source gives no amount, describe it in words and say so.
- `make` and `apply` steps: `title`, plus optional `t` (seconds, with `source.timecodes`), `tips` and `note`. Put safety warnings in `note`.
- Photo: `Images/cover.webp` in the recipe's folder, added with `image-prep.html` like a set's cover.

Link it from a guide by adding `recipe` to the paint it replaces, then run `build-sets.mjs`.

## Changing a set later

Step ids (`2.3` = phase 2, step 3) come from position. Image names and the notes users save in the viewer follow position, so append new phases at the end and new steps at the end of a phase. Inserting, reordering or deleting moves photos and saved notes onto the wrong steps.
