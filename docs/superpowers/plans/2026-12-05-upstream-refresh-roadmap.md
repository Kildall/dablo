# dablo upstream refresh — roadmap

**Spec:** `docs/superpowers/specs/2026-12-05-upstream-refresh-design.md`

The spec covers five independent subsystems, so it is built as six plans. Each ends with
working, testable software. Plans 2 to 5 are written when plan 1 is done, against the
real restructured tree and the unlisted-changes list plan 1 produces; writing them now
would mean guessing at file contents that plan 1 replaces.

| # | Plan | Ends with | Depends on |
|---|---|---|---|
| 1 | **Foundation** (`2026-12-05-refresh-1-foundation.md`) | Clean upstream at the pinned versions, built by dablo's CI under non-`latest` tags, running on the Pi test stack against a copy of the live database, with a scripted two-client call passing. A verified backup. A list of every dablo change the verdict table does not name. | none |
| 2 | **Server keepers** | Invite rules inside upstream's sign-up handler, `/admin/invites`, admin CLI, user lookup endpoint, absolute autumn redirects. Server tests green; invite scenarios pass on the test stack. | 1 |
| 3 | **Voice and screen share (web + SDK patches)** | Reconnect, hook leak fixes, adaptive stream, boost context, split view, fit-all grid, on-tile controls, quality options and mid-share change, self-hosted noise-suppression file. Scripted call scenarios pass, including the network-cut reconnect with the 10-second token. | 1 |
| 4 | **Social, admin UI, settings, removals (web)** | Add Friend preview, friend toasts, `/friends` home, Invite to Server, Instance Admin page, settings changes, admin-panel and Stripe removal. Scripted scenarios pass. | 1, 2 |
| 5 | **Desktop** | Server selector on upstream's window code, picker thumbnails, permission handlers, badge, flashFrame, dablo update source. Linux build passes scripted checks; macOS build launches on the Mac mini. | 1, 3, 4 |
| 6 | **Cutover and release** | Live stack on the new version with data intact, rollback rehearsed, desktop released, test stack and its data deleted, `CLAUDE.md` and homelab docs updated; updates root compose/config/push script/README/CLAUDE.md; converts live Mongo to a single-node replica set. Needs the owner's go-ahead at the time and the owner's Windows machine once. | 2, 3, 4, 5 |

Plans 2, 3 and the non-admin parts of 4 can proceed in parallel once plan 1 is done.
