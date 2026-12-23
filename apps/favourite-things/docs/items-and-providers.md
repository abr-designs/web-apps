---
created_by: Claude (claude-opus-5-6)
date: 2026-12-22
---

# Items and providers

## Categories

| Kind | Added by | Source | `id` | `img` key | Card opens |
|---|---|---|---|---|---|
| `song` | Paste a Spotify track, album or playlist link | Spotify oEmbed | `track:<id>`, `album:<id>` or `playlist:<id>` | `i:` or `m:` plus image ID | Spotify's player, inside the card |
| `movie` | Search | Wikipedia | Page ID | `u:` or `t:` plus Wikimedia path | Letterboxd search for the title |
| `show` | Search | Wikipedia | Page ID | `u:` or `t:` plus Wikimedia path | IMDb search for the title and year |
| `game` | Search | Wikipedia | `w:` plus page ID | `u:` or `t:` plus Wikimedia path | Backloggd search for the title |
| `game` | Paste a Steam store link in the same box | The link itself, no request | Steam app ID | Empty, image is built from the ID | Steam store |
| `book` | Search | Open Library | `/works/OL<n>W` | Cover ID | Open Library |

Image prefixes keep links short: each stands for a known host. `compactImage()` creates the key and `imagesFor()` expands it into the URLs to try in order, so change them together. When none load, `renderArt()` shows a cover with the item's title.

Three more keys can replace the ones above:

| Key | Allowed on | Image |
|---|---|---|
| `z:<n>/<n>` | Shows | TVmaze poster |
| `u:` or `t:` plus Wikimedia path | Steam games too | Wikipedia image, for games whose Steam art is missing |
| `h:<link without https://>` | Every kind | A pasted link. `customImageKey()` accepts only `https`, a named site and up to 300 characters |

Songs are square and every other kind is 2:3 (`.art` in `css/style.css`). `needsFit()` picks which images are shown whole over a blurred copy instead of being cropped.

`isSearchedGame()` tells the two kinds of game apart by the `w:` prefix, which decides their link and default image. The same game added both ways isn't caught as a duplicate.

On the shared page a song's card is Spotify's embedded player (`renderSongCard()`, address from `playerFor()`) with the note below. The player shows Spotify's own cover, title and artist, so an edited title or a changed image appears only in the editor and in "The best of the best" on ranked lists. Its `allow` list leaves out `autoplay`, so music starts only from a click in the player. Spotify plays short previews to visitors who aren't signed in.

Titles and subtitles stay editable after lookup. Movie, show and searched game cards open a search built from the title, so editing the title changes where the card goes.

## Provider rules

- Sources must be free of API keys and callable from the browser (CORS). The app has no server. Steam's store API and Letterboxd block browser requests, which is why a Steam link is read without a request and movies open a Letterboxd search.
- A lookup returns items from `makeItem()`. It throws `LookupError` with `unsupported-link`, `not-found` or `network`; `errorText()` in `js/addDialog.mjs` turns the code into a message.
- Lookups take `fetchImpl` as a parameter so tests run without the network.
- Requests time out after 10 seconds. Searches show at most 8 results.

**Games** go through `searchGames()`, which reads a pasted Steam link or searches Wikipedia with the same filter approach as movies.

**Movies and shows** go through `screenProvider` in `js/providers.mjs`. Wikipedia results are filtered by their description (`KEEP`), so a missing title usually means its description doesn't match. TMDB is the agreed backup: replace `screenProvider`, and note that its IDs and images need new rules in `js/items.mjs` while the Wikipedia ones keep working for old links.

## Finding images

`js/artwork.mjs` looks for images in two places:

- `fillImage()` runs in the background after an item is added. Shows take a TVmaze poster even when Wikipedia has an image, because Wikipedia's are often wide title cards. Books without a cover take one from another edition. Steam games ask Wikipedia only when Steam has no art.
- `findImages()` lists every match for the Change image dialog, with the item's original source included.

A match needs the same title (`sameTitle()`, which ignores case, accents and punctuation other than `+` and `#`), plus a year within one for shows, movies and games, or the same author for books. The automatic TVmaze lookup is stricter, because nobody checks its result: it needs the one show from the item's exact year, or the only show with that title. Lookups that fail are silent.

TVmaze's licence asks for a credit. `renderCredit()` shows it in the editor, and on a shared page when a show uses a `z:` key as its image or its still.

Sources ruled out: Apple Books (artwork allowed only beside a store badge), Google Books (shared keyless quota runs out) and CheapShark (refused the test request).

## Stills behind items

The shared page puts a wide still behind each item, blurred and faded. `findStills()` in `js/artwork.mjs` finds its key (`bg`) in the editor, after an item is added and again on opening a draft for items without one. Visitors never run a lookup. Links shared before stills existed, and items without one, use the cover.

| Kind | Source | `bg` key |
|---|---|---|
| `movie` | Metahub, by the IMDb ID on the page's Wikidata entry (P345) | `tt<digits>` |
| `show` | TVmaze background, the smallest at least 1280 pixels wide, or Metahub when TVmaze has none | `z:<n>/<n>`, or `tt<digits>` |
| `game` from search | Steam's wide library art, by the Steam ID on Wikidata (P1733) | `s:<app ID>` |
| `game` from a Steam link | The same art, from the item's own ID | Empty |
| `song`, `book` | None | Empty |

Wikipedia refuses requests after about ten quick ones. Searches therefore keep each result's Wikidata ID, a draft's missing IDs are looked up together (`loadEntities()`), and still lookups wait and retry when refused (`patientFetch()`). Share and Preview say so while lookups are running.

Metahub is an unofficial, keyless host. If it goes away, movies and some shows fall back to their covers, and TMDB is the replacement to consider.

## Add a category

1. `js/items.mjs`: `KINDS` (sets shelf order), `KIND_LABELS`, `KIND_SINGULAR`, `VALID_ID`, `VALID_IMG`, `linkFor()`, `imagesFor()`, `compactImage()`, plus `VALID_BG`, `stillsFor()` and `needsStill()` if it has stills.
2. `js/codec.mjs`: an unused letter in `KIND_CODES`. Read `docs/share-links.md` first.
3. `js/providers.mjs`: the lookup or search.
4. `js/addDialog.mjs`: `SINGULAR`, plus an entry in `PASTE` or `SEARCH`.
5. `js/editor.mjs`: `SINGULAR` and `SUB_PLACEHOLDER`.
6. `js/artwork.mjs`: a list in `SOURCES`, empty if none.
7. `css/style.css`: the artwork shape, if 2:3 doesn't suit (`.art-<kind>`, and the ratio in `renderArt()`).
8. `tests/`: ID and image rules, link, provider mapping and a codec round trip.
9. The table above, the kind codes in `docs/share-links.md`, and `description` in `app.json`.

Removing or renaming a kind drops those items from links already shared.
