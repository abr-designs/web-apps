---
created_by: Claude (claude-opus-5-5)
date: 2026-12-21
---

# Favourite Things design

## Intent

A web app for sharing your favourite things of the year: songs, movies, shows, games, and books, each with an optional note. The person builds a list, and the app gives them one share link that carries the whole list. Anyone opening that link sees a read-only landing page with artwork and details pulled in automatically, plus a "Create your own" button that takes them to the empty editor.

The person never has to upload an image or type metadata by hand. They paste a link or search a title, and the app fills in the title, artwork, and destination link.

## Goals

- Add songs (Spotify), movies, shows, games, and books, each with an optional note.
- Images and metadata are retrieved automatically.
- One share link holds every item and note; opening it needs no server or account.
- The draft survives closing the browser and reappears when the base URL is reopened.
- The shared view is a polished landing page with a light and dark toggle, and every item is a clickable link to its source.
- A "Create your own" button on the shared view opens the base URL.

## Non-goals

- Accounts, sync between devices, or editing a list someone else shared.
- Inline media players (Spotify or Steam iframes). Items are cards that link out.
- Ratings or per-category limits.

## Anti-goals

- Any server, Worker, proxy, or hosted database. The app stays fully static and client-side (option C, a Letterboxd scraping Worker, was rejected for this reason).
- Asking the person to upload an image, or requiring one. Pasting an image link became an optional extra on 2026-12-22 (see "Artwork").
- Rendering shared-link content in a way that can run script or link to arbitrary sites. Since 2026-12-22 an image, and only an image, may come from any `https` site.

## Constraints

- Repo default stack: plain HTML, CSS, and JavaScript, no build step, no dependencies. Lives at `apps/favourite-things/` with an `app.json`, deployed by the existing Pages workflow.
- Shared logo: the two logo lines on `index.html`, then `node scripts/sync-logo.mjs`.
- Only browser-callable, keyless sources. Verified on 2026-12-21 by checking `Access-Control-Allow-Origin`:
  - Spotify oEmbed (`open.spotify.com/oembed`): allowed.
  - iTunes Search (`itunes.apple.com/search`): allowed.
  - Open Library (`openlibrary.org/search.json`): allowed.
  - Wikipedia API (`en.wikipedia.org/w/api.php` with `origin=*`): allowed.
  - Update during build (2026-12-21): iTunes Search answers but returns no movies and almost no TV shows, so movie and show search moved to Wikipedia, approved by the requester.
  - Steam store API (`store.steampowered.com/api/appdetails`): blocked.
  - Letterboxd: blocked, with no public API or embed.
  - Game sources, checked on 2026-12-22: Steam search, GOG and IGDB are blocked; CheapShark is allowed but lists PC store games only; RAWG answers browsers but needs an API key.
- Cookies cap at about 4 KB, which a list with notes can exceed. Local persistence uses localStorage, which also survives a browser restart (agreed substitute for the "cookies" in the request).

## Approaches

**Metadata for movies and shows.** Considered: (A) keyless title search (first iTunes, replaced by Wikipedia during the build), with the viewer link going to a Letterboxd search for the title; (B) TMDB API, best data and exact Letterboxd links but needs a public API key; (C) a Cloudflare Worker that reads a pasted Letterboxd page. Picked A. B is the backup, so the movie and show lookup sits behind a provider interface that a TMDB provider can replace later. C is ruled out by the serverless anti-goal.

**Game search (added on 2026-12-22 at the requester's ask).** Considered: (A) Wikipedia search, keyless, covers console and PC games and reuses the movie search, though a very small game may have no page or image; (B) RAWG, a dedicated games database, but its key would be public and it needs a backlink; (C) CheapShark, keyless but with no console exclusives. Picked A, keeping the Steam link paste as the fallback for games Wikipedia lacks. For the card link, a Backloggd search was picked over the Wikipedia article and a Steam search because it mirrors movies opening Letterboxd.

**Shared page look (added on 2026-12-22).** Considered: (A) Spotlight, one large cross-fading banner per category, strongest for artwork but with less identity per category; (B) Chapters, a full screen per category, dramatic but with no real opening for the list title; (C) Countdown, a faded banner per item, too long to scroll for big lists; (D) Living shelf, the old shelves with a changing backdrop, the smallest change. Picked A for the top of the page and B for the categories, which covers the gap in each.

**Missing artwork (added on 2026-12-22).** Considered: (A) automatic lookups only, which keeps links short and hosts known but leaves some items without an image; (B) automatic lookups plus an optional pasted link, which covers everything at the cost of longer links and unknown image hosts. The requester picked B. Sources ruled out: Apple Books, whose terms allow artwork only beside an Apple store badge; Google Books, whose keyless quota was used up when tested; CheapShark, which refused the test request.

**App structure.** Considered: (A) one `index.html` with two modes, chosen by the URL fragment; (B) separate `index.html` editor and `view.html` viewer. Picked A: fewest files, shortest link, card rendering shared in one place, and "Create your own" is the same URL with the fragment removed. A third idea, a bundled compression library, was dropped because the built-in `CompressionStream` works in all current browsers and compresses better.

## Decided

**Visual direction.**

- **Palette.** P3 Evergreen. Light: background `#F3F6F2`, surface `#FFFFFF`, text `#1E2B24`, muted `#66756C`, accent `#2E7D5B`, accent 2 `#B08A12`. Dark: background `#111A15`, surface `#1A261F`, text `#E7EFE9`, muted `#93A399`, accent `#5CC092`, accent 2 `#E2BE4A`.
- **Typeface.** Outfit (Google Fonts, weights 400, 600, 700) for all text, chosen after the build to replace a Georgia serif heading that read as too close to Claude's own look.
- **Layout.** The editor uses category shelves: a top bar, a centred hero with the title and header fields, then one labelled row of editable cards per category. The shared page used the same shelves at first and now uses the layout under "Shared page". The logo stays fixed bottom-right on both.

**Shared page (redesigned on 2026-12-22 at the requester's ask).** The first version was too plain. The requester asked for bigger titles, faded banners, and cross-fades or slides, and picked a mix of two mockups: Spotlight for the top of the page and Chapters for the categories.

- **Spotlight opening.** It fills the first screen. The list title is the giant text and stays put, with the intro below it. Below it, the first item of every category stands in one row with the category name underneath (changed at the requester's ask, because a single cross-fading cover looked like a list of one). Focus moves along the row every 5 seconds: the focused item grows and shows its name, and the faded banner behind changes to its artwork. Pointing at an item focuses and holds it. A bar at the bottom of the section fills up until the focus moves on; it stops with the motion and is left out when there is only one category.
- **Category chapters.** Each category with items gets a section at least one screen tall, with its name in giant type over a faded banner and its cards below. The name and cards slide up the first time the section scrolls into view. The banner cross-fades through that category's artwork. Hovering or focusing a card shows that card's artwork and holds it there.
- **Cards.** They keep their artwork, link, note and rank badge, and their images line up along the top. A category with more cards than fit scrolls sideways.
- **Scrolling.** It settles gently onto each section without trapping the visitor. A section grows past one screen when its notes are long, so no text is cut off.
- **Banners.** The artwork is enlarged and blurred, because many source images are small. An item with no artwork, or whose image fails, leaves the plain background.
- **Motion control.** A "Pause motion" button in the top bar stops the cross-fades. Visitors with reduced motion set start paused, with no slides or fades.
- **Scope.** Preview shows the new page because it opens the share link. The editor, drafts, share link format and message pages (bad link, old browser) stay as they are.

**Header.** It has a name field, a year field (defaulting to the current year), and an optional one-line intro. The title defaults to "{Name}'s Favourites of {Year}", and a title override field, when filled in, replaces that text completely.

**Adding items.**

| Kind | Input | Source | Viewer link |
|---|---|---|---|
| Song | Paste a Spotify track, album, or playlist link | Spotify oEmbed: title, cover | The Spotify URL |
| Movie | Search by title, pick a result | Wikipedia search: title, year, poster | Letterboxd search for the title |
| Show | Search by title, pick a result | Wikipedia search: title, year, image (placeholder when the article has none) | IMDb search for the title and year (Letterboxd covers films only) |
| Game | Search by title, pick a result | Wikipedia search: title, year, box art | Backloggd search for the title |
| Game | Paste a Steam store link in the same box | App ID and name parsed from `/app/<id>/<Name_Slug>/`; header image from Steam's image server by ID | The Steam store page |
| Book | Search by title or author | Open Library: title, author, cover | The Open Library work page |

Songs are paste-only because Spotify search needs a login.

**Searched games.** Their ID is `w:<Wikipedia page ID>`, because Steam app IDs are also plain numbers. This needs no new link version; an out-of-date cached page leaves these games out until it is refreshed. They use the same tall card as pasted Steam games (see "Artwork"). The same game added both ways is not caught as a duplicate.

**Share link.** List JSON, deflate-raw compressed with `CompressionStream`, base64url encoded, placed in the fragment as `#v1=...`, where the number is the format version (changed on 2026-12-22 from `#d=...`, which still opens as version 1). Every released version keeps its own decoder; see `apps/favourite-things/docs/share-links.md`. The fragment never reaches a server. The payload includes each item's resolved title, subtitle, and image, so the shared page renders without any network lookups. A soft warning shows when the link passes about 4,000 characters; there is no hard cap.

**Ranked order (added during the build at the requester's ask).** An optional "Show as ranked" switch in the editor puts #1, #2, #3 badges on each category's cards, numbered per category in the card order set by dragging or with the move buttons. The setting travels in the share link (wire key `r: 1`, omitted when off) and defaults to off.

**Empty categories.** The shared view renders a shelf only for a category with at least one item; a category with none leaves no heading, placeholder, or gap. The editor shows every category so each has its add button. If the list has no items at all, the Share action explains that there is nothing to share yet.

**Artwork (added on 2026-12-22 at the requester's ask).** The requester wanted the same image size across a category and a fallback for items without images, and picked automatic lookups plus an optional pasted image link.

- **One shape per category.** Songs are square and everything else is tall 2:3, in the editor and on the shared page. Cards in a row line up along the top, so image edges match whatever the text length.
- **Images of another shape.** An image that would lose more than 20% to cropping sits whole over a blurred copy of itself. Closer shapes fill the card.
- **Automatic sources.** The lookup runs in the background after an item is added, so adding stays instant.

| Kind | Order tried |
|---|---|
| Song | Spotify cover |
| Movie | Wikipedia poster |
| Show | TVmaze poster, then the Wikipedia image |
| Game from a Steam link | Steam tall art, Steam wide art, then the Wikipedia image |
| Searched game | Wikipedia image |
| Book | Open Library cover, then the cover of another edition with the same title and author |

- **Matching.** A fallback is used only when its title matches, ignoring case, accents and punctuation other than `+` and `#`, and its year is within one of the item's year when both are known. For shows the automatic lookup needs an exact year, unless only one show has that title. A wrong poster is worse than none.
- **Change image.** Every card in the editor has this button. It lists the images found for that item and has a field for an image link. This is also how items added before this change get an image.
- **Pasted links.** Only `https` links up to 300 characters, on a named site, are accepted, and the image must load before it is saved. The person is told that the image can vanish if that site removes it. The trade-offs accepted are longer share links and that site seeing visitors' IP addresses.
- **Title cover.** When no image loads, the card shows a designed cover with the item's full title.
- **Credit.** TVmaze's licence asks for a credit, so the editor and any shared page using its images show "Show posters from TVmaze" with a link.

**Untrusted links.** A shared link is input from anyone. On decode, every viewer link is rebuilt from the item's kind and ID (Spotify URL, Wikipedia page ID, Steam app ID, Open Library key) and every image URL is accepted only from a known image host or as a checked `https` link used solely as an image source; anything else is dropped. Names, titles, and notes are rendered as text, never as HTML.

**Modes.** `index.html` with a share fragment renders the read-only viewer, and without it the editor. Opening a shared link never reads or writes the visitor's own saved draft.

## Builder check calls (designer's calls, open to correction)

- **Editable item text.** Every item's title and subtitle stay editable in the editor after lookup, to fix imperfect metadata (a Steam slug title, a Spotify track with no artist). Links and images stay derived from the source.
- **Steam.** Title comes from the URL slug with underscores turned into spaces, keeping Steam's casing. A link without a slug (`/app/620/`) gets "Steam app 620" as an editable title. The image is built from the ID on Steam's image server; its order and fallbacks are under "Artwork".
- **Spotify.** Tracks, albums, and playlists all sit on the Songs shelf, with a small type label ("Album", "Playlist") when not a track. oEmbed gives no artist, so the subtitle starts empty and is optional. Image hosts allowed: `i.scdn.co`, `mosaic.scdn.co`, `image-cdn-*.spotifycdn.com`.
- **Trusted fields.** Titles, subtitles, names, and notes are untrusted text, rendered with `textContent`. Links are rebuilt on decode from kind plus ID (Spotify type and ID, Wikipedia page ID, Steam app ID, Open Library key); a search link built from a title has the title URL-encoded.
- **Compact images.** Images whose URL is derivable (Steam, Open Library `cover_i`) store only the ID. Wikipedia and Spotify images store the path after the known host, with a short host prefix. This keeps a 30-item list well under the 4,000-character warning.
- **Draft.** One draft, autosaved to localStorage on every edit. "Create your own" opens the base URL, which restores the visitor's own draft if they have one, else an empty editor.
- **Browser support.** `CompressionStream` is in every current browser (Safari 16.4 and later). Where it's missing, the page shows a short message asking for a newer browser; no uncompressed fallback.

## Left to the builder

- File split inside `apps/favourite-things/` (for example `js/codec.js`, `js/providers/*.js`, `js/editor.js`, `js/viewer.js`), following the folder shape of existing apps such as `apps/snackable/`.
- Compact payload keys and a version field, so later formats can still read old links.
- Editor interactions: the add dialog, reordering within a shelf (drag and drop, plus move buttons for the keyboard), removing items, the Share action (copy link) and a Preview action.
- Debounce and result count for search, and loading or error states when a source fails.
- Theme toggle default (follow the system setting) and where the choice is remembered.
- Tests for the codec and link parsers under the app's `tests/` folder, which is not published.
