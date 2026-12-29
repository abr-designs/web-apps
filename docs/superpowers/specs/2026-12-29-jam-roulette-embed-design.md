---
created_by: Claude (claude-opus-5-6)
date: 2026-12-29
---

# Jam Roulette Embed Design

## Goal

A spinner-only version of Jam Roulette that can be placed in Notion or any iframe. The person making the embed can fix some reels, and viewers see those values as read-only.

Success criteria:

- The widget shows only the reels, a Spin button and a "Spin yourself" link to the full app.
- Locked reels show their value and a lock icon. Viewers cannot unlock or re-roll them.
- Using a widget leaves the viewer's own Jam Roulette settings, and every other widget, unchanged.
- The full app and its existing share links work as they do today, apart from one new button.

## Approaches

| Approach | Trade-off | Outcome |
|---|---|---|
| `?embed` mode on `index.html` | Smallest change and one source for the reels. Loads some hidden markup | Picked by the user |
| Separate `embed.html` | Cleaner page, but needs `main.js` split into modules and a logo check exemption | Not picked |
| Script tag that draws on the host page | Does not meet the Notion and iframe requirement | Dropped |

## Link format

`https://<site>/jam-roulette/?embed#mechanic=<key>&input=<key>&palette=&lock=input&max=16`

- Reel keys are the same as in share links. A reel shows in the widget when its id is present. An empty or unknown value shows "?" until the first spin.
- `lock` is a comma-separated list of reel ids. A lock applies only when that reel has a valid value.
- `max` is the palette colour limit, 2 to 64, defaulting to 16.
- A link with no known reel ids shows all reels.

## Widget behaviour

- Hidden: title, reel toggles, prompt box, Copy link, colour slider, footer and logo. The class that hides them is set in `<head>`, so the full page never flashes.
- Locked reels show a static lock icon. Other reels show no lock control.
- If every visible reel is locked, the Spin button is hidden.
- The widget neither reads nor writes `localStorage`, and spinning leaves its URL alone. Reloading returns it to the state in its link.
- "Spin yourself" opens the full app in a new tab with the widget's current result, all reels unlocked.
- Reels and spacing are more compact so the widget fits narrow Notion columns.

## Full app change

A "Copy embed link" button beside Copy link copies a widget link built from the reels in play, their results, locks and max colours. It is disabled while the reels spin and when no reel is in play.

## Documentation

- `apps/jam-roulette/README.md`: the link format, how to add it in Notion, and an iframe snippet.
- `CLAUDE.md`: embed views meant for other sites are exempt from the logo rule.

## Out of scope

- Preventing someone from editing the link to change its locks.
- Saving or sharing results between viewers.
- Theme options for the widget.

## Verification

Load the widget in a local iframe page at wide and narrow widths. Confirm that locked reels hold through repeated spins, stored settings stay unchanged, a reload restores the link's state, "Spin yourself" carries the result over, and old share links still open. Run the repo's script tests, directory build and logo check. Notion itself can be tested only once a deployed preview exists.
