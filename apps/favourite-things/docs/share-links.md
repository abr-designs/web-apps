---
created_by: Claude (claude-opus-5-6)
date: 2026-12-22
---

# Share links

A share link holds the whole list in the URL fragment, which browsers never send to the server. The optional short link is the one exception (see Short links). Links people have already sent can't be updated, so every released version must keep opening.

## Format

```
https://<site>/favourite-things/#v1=<payload>
                                 ^^ version
```

The version sits outside the payload, so a new version can change everything after the `=`, compression included.

| Version | Fragment | Payload |
|---|---|---|
| 1 | `#v1=`, or `#d=` on links made before versions were added | JSON with short keys, deflate-raw, base64url |

### Version 1 keys

| Level | Keys |
|---|---|
| List | `v` always 1, `n` name, `y` year, `t` title, `i` intro, `r` 1 when ranked, `it` items |
| Item | `k` kind, `d` id, `ti` title, `s` sub, `im` img, `bg` still, `no` note |
| Kind codes | `s` song, `m` movie, `t` show, `g` game, `b` book |

Empty strings and an off `ranked` are left out.

## How it works

- **Write:** `shareHash()` builds the fragment, always in the version set by `LINK_VERSION`.
- **Copy:** `copyLink()` in `js/shareDialog.mjs` puts two versions on the clipboard: a link named after the list (`headerTitle()`) for apps that accept formatted text, and the plain address for the rest. If the browser refuses, only the address is copied, and if it refuses that too, the dialog shows the link to copy by hand.
- **Preview card:** the `og:` tags in `index.html` give chat apps a card. It is the same for every list, because the fragment never reaches the server. Leave out `og:url`: apps may link to it instead, which would drop the list. The image, `preview-card.png` (1200 x 630), is loaded from the live site, so a change to it shows only after merging to `main`.
- **Read:** `modeFor()` splits the version from the payload, and `decodeList(payload, version)` picks that version's decoder from `DECODERS`.
- Every decoder returns the current list shape (`docs/architecture.md`), so the rest of the app never sees a version.

| Problem | Error | Page shown |
|---|---|---|
| Version above `LINK_VERSION` (an out-of-date cached page) | `NewerVersionError` | "This link needs a newer version of the page" |
| Cut off, corrupt or too large | `CodecError` | "This link looks incomplete" |

Limits: decoding stops at 256 KB of expanded data and keeps 200 items. The Share dialog warns when a link passes 4,000 characters.

## Short links

The Share dialog can copy a short link made by is.gd, which redirects to the full link.

- `shorten()` in `js/shareDialog.mjs` sends is.gd the full link, and with it the whole list. This happens only when someone picks Short link and presses Copy. Keep the text that tells them so.
- A short link works only while is.gd runs. The full link depends on no other service.
- is.gd accepted 4,989 characters and refused 7,629 when checked on 2026-12-23, so longer lists than `SHORT_LINK_MAX` get the full link only.
- is.gd refuses `localhost` addresses, so test a real short link from a deployed preview.
- TinyURL was ruled out because it lets only its own site read the short link it makes (CORS).

## Does my change need a new version?

| Change | New version? |
|---|---|
| Add an optional key whose absence means the old behaviour (as `r` and `bg` did) | No |
| Add a category with an unused kind code | No. An out-of-date page leaves those items out until it is refreshed |
| Add an image key prefix (as `z:` and `h:` did) | No. An out-of-date page shows the item without its image until it is refreshed |
| Rename, remove or reuse a key or kind code, or change what a value means | Yes |
| Change the compression, encoding or JSON structure | Yes |

**Rules in `js/items.mjs` affect old links and saved drafts.** Tightening `VALID_ID` or `VALID_IMG`, lowering a limit or removing a kind makes both lose items, images or text under any version. Only loosen them, or convert old values both in the old version's decoder and in `loadDraft()`, because drafts pass through no decoder.

## Add a version

Example: version 2, in `js/codec.mjs` unless noted.

1. Keep every version 1 link decoding to the same content. Give version 2 its own copies of any constant or helper whose meaning differs. Adding an unused kind code is safe.
2. Write `decodeV2()`, returning the current list shape. Keep the size and item limits.
3. Change `encodeList()` to write the new format. The old encoder can go.
4. Add `2: decodeV2` to `DECODERS` and set `LINK_VERSION` to 2.
5. If the list shape changed, add each new field to `sanitizeList()` or `sanitizeItem()` in `js/items.mjs`, which drop any key they don't list, and give it a default there. That covers older links and saved drafts. Add it to `emptyList()` in `js/draft.mjs` too.
6. In `tests/codec.test.mjs`, add a version 2 link to `FROZEN_LINKS`. The test fails until every version has one. Never edit or regenerate an existing entry; if a new version can hold something older ones can't, give it its own expected list.
7. Tests that inspect the version 1 wire format through `encodeList()` need updating for the new format.
8. Add a row to the table under Format.

The `v` inside the list object and the version 1 payload is separate from `LINK_VERSION`. `decodeV1()` requires it to be 1, so leave it at 1.
