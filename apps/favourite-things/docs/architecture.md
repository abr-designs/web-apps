---
created_by: Claude (claude-opus-5-6)
date: 2026-12-22
---

# Architecture

One page (`index.html`), plain ES modules, no build step and no server. Paths are relative to `apps/favourite-things/`; run commands from the repo root.

## Modes

`boot()` in `js/main.mjs` runs on load and on every `hashchange`. `modeFor()` in `js/draft.mjs` picks the mode from the URL fragment.

| URL | Mode | What happens |
|---|---|---|
| No share fragment | Editor | `renderEditor()` loads the draft and saves it on every change |
| `#v<N>=<payload>` or the older `#d=<payload>` | Viewer | `decodeList()`, then `sanitizeList()`, then `renderViewer()`, or the bad link page when no valid items are left |

`boot()` starts by calling `resetViewer()`, which stops the timers and observers of the shared page it replaces. The viewer never reads or writes the visitor's own draft. The editor module is only downloaded in editor mode. A browser without `CompressionStream` gets a message page in both modes.

## File map

| File | Owns |
|---|---|
| `js/main.mjs` | Startup, mode switch, choice of error page |
| `js/codec.mjs` | Share link format and versions (`docs/share-links.md`) |
| `js/items.mjs` | Categories, cleaning of untrusted lists, item links and images, page heading, shelf grouping |
| `js/draft.mjs` | Saved draft, `modeFor()` |
| `js/editor.mjs` | Editor page, Share, Preview, Picture and Embed, reorder, remove and undo, toast |
| `js/addDialog.mjs` | Add dialog: paste a link or search |
| `js/imageDialog.mjs` | Change image dialog: pick a found image or paste a link |
| `js/editDialog.mjs` | Full-screen window for editing one item on a phone |
| `js/widget.mjs` | Compact view for another site's frame, and its address |
| `js/embed.mjs` | The HTML banner for other sites: its covers, colours and markup |
| `js/embedDialog.mjs` | Embed dialog: HTML or Notion, colour choice, preview and copy |
| `js/picture.mjs` | Draws the square picture for chat apps |
| `js/pictureDialog.mjs` | Picture dialog: colour choice, share and download |
| `js/shareDialog.mjs` | Share dialog: copies the full link, or a short one from is.gd (`docs/share-links.md`) |
| `js/choicePicker.mjs` | Row of radio buttons in the Share, Embed and Picture dialogs |
| `js/dragCards.mjs` | Drag and drop within a row or list of cards |
| `js/outsideClick.mjs` | Closes a dialog on a click outside it |
| `js/artwork.mjs` | Finds images for items (`docs/items-and-providers.md`) |
| `js/providers.mjs` | Spotify, Steam, Wikipedia and Open Library lookups (`docs/items-and-providers.md`) |
| `js/viewer.mjs` | Shared page (Spotlight opening with the title, "The best of the best" row on ranked lists and See more prompt, one chapter per category with the highlighted item's note next to its cards, section bars down the left edge), when its motion runs, and the message pages |
| `js/rotator.mjs` | Steps through items on a timer, with no DOM code |
| `js/backdrop.mjs` | Cross-fading banner behind each shared page section |
| `js/cards.mjs` | `el()` helper, artwork, rank badge, read-only card, song card with Spotify's player |
| `js/theme.mjs` | Light and dark toggle |
| `css/style.css` | Colour tokens, and styles for the editor, cards and message pages |
| `css/viewer.css` | Shared page layout and motion |
| `css/widget.css` | Compact view, and hiding the rest of the page around it |

## List shape

The draft, the editor and the viewer all use this object. `sanitizeList()` defines it.

```js
{ v: 1, name, year, title, intro, ranked, items: [{ kind, id, title, sub, img, bg, note }] }
```

- `title` replaces the default heading, "{Name}'s Favourites of {Year}", when filled in (`headerTitle()`).
- `items` is one flat array. Shelves filter it by `kind`, so order within a category is order in the array.
- `ranked` shows #1, #2, #3 per category, taken from that order, and adds "The best of the best" to the shared page's opening. An unranked list opens with its title alone.
- `img` is a compact key. `imagesFor()` turns it into the URLs to try.
- `bg` is the key of the still shown behind the item on the shared page, empty when there is none. `backdropsFor()` lists the still, then the cover.
- Text length limits are in `LIMITS` in `js/items.mjs`. The editor repeats them as `max` values in `js/editor.mjs`, so change both.

## Untrusted input

A share link can be written by anyone. Three rules keep it safe:

- Everything decoded passes through `sanitizeList()`, which drops items whose kind or ID is invalid and clears invalid image keys.
- Links and image URLs are rebuilt from the kind, ID and image key. A URL from the payload is never used directly.
- Item text reaches the page through `textContent` (`el()`), never `innerHTML`.

## Embed

The Embed dialog offers two forms. **HTML** writes a banner to paste into another site: the title, the intro, a link to the shared page, and the first cover of each category (`spotlightItems()`).

- Its HTML can use only inline styles, because many sites strip scripts, iframes and stylesheets. It is one line, because some editors turn line breaks into gaps.
- Images can't fall back once pasted, so `findCovers()` tests them first and writes in one that loads. An item without one gets a tile with its title.
- `embedHtml()` builds a string, so every value from the list goes through `escapeHtml()`.
- `EMBED_COLOURS` repeats the light and dark tokens from `css/style.css`, so change both. "Blend in" takes its text colour from the page around it.
- A banner is a snapshot: its link holds the list as it was when copied, and the rules in `docs/share-links.md` keep it opening.

**Notion** gives an address instead, because Notion's embed block takes a link and shows that page in a frame. It is the share link with `?embed=light`, `dark` or `device` before the `#` (`widgetUrl()`), and `bootWidget()` answers it with the compact view: one top pick at a time with its note.

- The inline script in `index.html` sets `data-embed` on the root element, plus the theme. "Device" sets no theme, so it follows the viewer's system. The saved theme isn't used.
- The compact view leaves out the logo, as the owner decided, because it would cover the content of a small frame.
- It never falls back to the editor. A link that lost its `#` part shows a message.
- Addresses already pasted can't be updated, so keep `?embed=` and its three values working.

## Picture

Chat apps don't show HTML, and they never see the part of a link after the `#`, so every list gets the same link preview. The Picture dialog draws a 1080 pixel square to send with the link instead.

- It uses the same items and colours as the banner, without "Blend in". The first category sits in front and the others fan out behind it (`fanPlaces()`).
- A canvas can only be saved when every image on it comes from a site that allows this (CORS). `loadBitmap()` fetches images itself, so one that isn't allowed fails there and gets a tile with the item's title. Spotify, Wikimedia, Steam, Open Library and TVmaze allowed it when checked on 2026-12-23.
- Share opens the device's share menu with the picture and the link as text, and copies the link because some apps drop the text. Devices whose menu can't take pictures get Copy link and Download.

## Browser storage

| `localStorage` key | Holds |
|---|---|
| `favourite-things:draft` | The list as JSON, cleaned by `sanitizeList()` on load |
| `favourite-things:theme` | `light` or `dark`; absent means follow the system |

## Theme and CSS

- Colours are tokens at the top of `css/style.css`. Light tokens are in `:root`. Dark tokens appear **twice**: in `:root[data-theme="dark"]` and in the `prefers-color-scheme: dark` block. Edit both.
- An inline script in `index.html` applies the saved theme before first paint. It repeats the storage key from `js/theme.mjs`.
- At 720px and narrower the shared page switches to its phone layout: a ranked list's opening shows the focused item large (`.spotlight-features`) over a strip of thumbnails, and each category is a row of covers to swipe, with the middle one's note below and songs in Spotify's short player. Swiping up or down lands on the next category. Wider screens hide the large view and put the note to the right of the cards; a category without any notes gives its cards the full width. `PHONE` in `js/viewer.mjs` repeats the 720px, so change both.
- A category's highlight moves on by itself, waiting longer on longer notes (`readingTime()`). Swiping the row or using a player in it stops that until the visitor presses Play motion.
- At 720px and narrower the editor shows each category as a list of short cards (`compactCard()`), edited in a window (`openEditDialog()`). Wider screens edit in the card itself (`editableCard()`). Both use the fields from `itemFields()`. `PHONE` in `js/editor.mjs` sets the width; the styles follow the classes it adds.
- The font is Outfit, set by the Google Fonts link in `index.html` and the `--font` token.

## Run and test

```bash
node --test apps/favourite-things/tests/*.test.mjs
npx --yes http-server apps/favourite-things -p 8137 -c-1
```

CI does not run this app's tests, so run them before pushing. `tests/fakeDom.mjs` stands in for the browser in the editor, image dialog and shared page tests; it covers only what they use, so check layout and real image loading in a browser. The page needs a server because browsers block ES modules on `file://`. The site build leaves out `docs/` and `tests/` by exact name, so keep both lowercase.
