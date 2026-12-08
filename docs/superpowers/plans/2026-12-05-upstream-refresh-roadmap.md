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

## Carried forward from plan 1 (finished 2026-12-06)

Open items the plan-1 reviews deferred, by the plan that owns them.

- **Plan 2 (server):** `config/Revolt.toml` `invite_only` must be `true` (live is `true`, repo says `false`); make `teststack/Revolt.toml.tmpl`'s `invite_only` switchable for invite scenarios; in `docker/server.Dockerfile` restore `/usr/bin/uname` in the crond image, pin the cargo-chef version, fix the "mirrors upstream" comment.
- **Plan 3 (voice):** add an audio-energy assertion to `teststack/e2e/lib/rtc.ts` (packet counts prove transport, not audibility); cover noise suppression as its own run (the harness blocks the RNNoise download by default); tighten the loose "Connected" selector and the context cleanup in `twoInCall`; `run.sh` should not copy back stale results when the install step fails.
- **Plan 4 (web):** the home wordmark renders as "Revo" because there are no web brand assets; add dablo's.
- **Plan 5 (desktop):** done. Branch build `Desktop: branch build` run 47632903361 on `refresh/p5` commit 3abeeb59c, green on Linux x64/arm64, macOS and Windows (artifacts only, no release job). With that run's builds, 2026-12-06: `scripts/desktop/pi-e2e.sh` on the Pi test stack (clean upstream server and web, tag `refresh`) passed 4 of 4 (add by address, register + restart still logged in, screen share through the web client's picker dialog to a browser viewer, single-source share without the picker); the macOS zip (ad-hoc signed, version 1.6.1) passed both `scripts/desktop/smoke.sh` launches on the Mac mini.
- **Plan 6 (cutover):**
  - Convert the live MongoDB from standalone to a single-node replica set and rehearse that as an in-place upgrade of a copy of the live data directory.
  - Merging to `main` moves `:latest` on all ten images and builds a draft desktop release: merge only at cutover; add `main` to the push triggers of `checks.yml` (done 2026-12-06, `refresh/p6docs`); retire the `refresh` tag.
  - **Done 2026-12-06 (`refresh/p6docs`):** backup hardening: `gzip -t` and `tar -tzf` on both tarballs, `verify-backup.sh` fails when `counts.json` has no collections, `image-digests.txt` records RepoDigests (`none` for a loaded image) beside the local ID, `gzip -t` in `load-dump.sh`. Not yet run against the live VM.
  - **Done 2026-12-06 (`refresh/p6docs`):** root `docker-compose.yml`, `config/`, `.env.example`, `README.md` updated and root `CLAUDE.md` rewritten; `push-images.sh` deleted (the Docker workflows replace it). The root compose passes `docker compose config` but has not been started; `teststack/` stays the tested reference.
  - Teardown: `teststack/destroy.sh`, the `dablotest-caddy:local` image on the Pi, the AdGuard rewrite `dablo-test.kildall.ar` on both `10.0.10.10` and `10.0.10.11`, the local `pre-refresh` git tag and the VM-local `:pre-refresh` image tags once rollback is no longer needed.
  - Reload the database copy before the final rehearsal (test accounts accumulate in it).
  - **Desktop release procedure:** bump `DABLO_DESKTOP_BUILD` in `scripts/desktop/release.env` for every release after the first; merging to `main` builds a draft release tagged `v<version.sh output>`; before publishing, test the update on Windows without publishing: on a machine with dablo 1.1.13 installed and logged in, download the draft's `RELEASES` and `Stoat-<version>-full.nupkg` into one folder and run `"%LocalAppData%\Stoat\Update.exe" --update=<that folder>`, then restart the app. Publish the draft as a normal (not pre-release) release only after the checklist passes: `update.electronjs.org` serves only published, non-prerelease releases.
  - **Windows checklist (a person, once):** after the update the tray shows the new version; the server list is intact and the user is still logged in; auto-connect starts straight into the server; `Ctrl+Shift+S` (the real keys: CI injects the key event) and tray → Switch Server show the selector; tray → Quit and closing with minimise-to-tray off really end the process (no `stoat-desktop.exe` left in Task Manager) and a relaunch keeps the login; screen share: the picker lists screens and windows with thumbnails, the chosen source is shared, Cancel works, sharing a window with audio works, and with a single screen and no other window the screen is shared without the picker; microphone in a call with a real device; a friend request while the window is in the background flashes the taskbar button and the flash stops on focus; the taskbar overlay badge shows the count and clears (also on Switch Server); desktop notifications appear without a permission prompt on the own server; close-to-tray and start-minimised behave as in Settings → Desktop; a fresh install from `stoat-desktop-setup.exe` on a profile without dablo works (SmartScreen warning expected: the build is unsigned).
  - **macOS:** unsigned (ad-hoc signature), so no auto-update: users download the zip, clear quarantine or right-click → Open, and replace the app by hand. Check by hand once, on the installed build: Quit (Cmd+Q, dock Quit) ends the process, and after a relaunch the user is still logged in with the server's cookies kept (real Keychain: CI runs with Playwright's mock keychain and could not assert cookie persistence on macOS); screen share end to end with the macOS 15 system picker and the screen-recording permission (the picker suite is skipped on macOS CI); the real Cmd+Shift+S; the microphone permission prompt in a call; notifications; dock badge count and dock bounce on a message while unfocused; reopening from the dock after closing the window (auto-connect, start minimised applies to the first window only).
  - **Linux:** Wayland was never run in CI (the quit path tears down the virtual microphone only there): check quit and screen share once on a Wayland session.
  - **Live re-run after merging plans 3 and 4:** done 2026-12-06 on `refresh/integ` (`scripts/desktop/pi-e2e.sh` 5 of 5 against the merged web image, with a live check that a friend request raises `setBadgeCount` and `flashFrame`); record in `teststack/README.md`.
  - **Web picker dialog thumbnails and frame-rate control (plan 5 Task 9):** done 2026-12-06 on `refresh/integ` (`ScreenSharePicker.tsx`, `screenSharePicker.ts`); checked live in the packaged Linux app.

## Live was cut over early (2026-12-06), on the owner's instruction

Live `dablo.kildall.ar` now runs **clean upstream** (server 0.16.5, web 0.18.3, LiveKit
1.13.4) from this branch's images, pinned as `sha-1aaa26b…` (server, web) and
`sha-4d2978d…` (LiveKit). Plans 2 to 5 are not built yet, so dablo's own features are
absent on live until they land. This changes plan 6 from "the cutover" to "roll the
keepers out and tidy up".

What the early cutover already did:

- Live Mongo converted in place to a single-node replica set (`rs0`), pinned by digest to
  8.2.9 (an untagged `mongo` now resolves to 9.x, which refuses the data). Rehearsed
  first on the Pi with a copy of the live data directory and the live config.
- Migrations 50 → 55 ran on live; every collection count equals the cold backup.
- New live compose: pinned image tags, upstream web container (port 5000, `VITE_*` env),
  Caddy sends root-relative autumn redirects (`/attachments/*`, `/avatars/*`, …) back to
  autumn until plan 2's absolute-redirect fix ships.
- Cold backup and `ROLLBACK.md`:
  `/Volumes/Tarismo/backups/dablo-refresh/cutover-20261206T030821Z/`. Old live files are
  kept on the VM as `*.pre-refresh`; old images as `ghcr.io/kildall/dablo-*:pre-refresh`.

## Plans 2 to 5 rolled out to live (2026-12-06 15:08 UTC)

The four keeper plans were built in parallel on `refresh/pN` branches, each reviewed by an
independent whole-branch review, fixed, merged into `upstream-refresh`, and run as one
merged build on the Pi test stack in both invite modes (run record: `teststack/README.md`).
The owner did not review the draft plans first ("don't stop until done"); decisions taken on
their behalf are listed below.

Live now runs server and web `sha-28b2239296ed90f82509ad5844621a4e9b7f86c1` (the build the
test run passed), LiveKit unchanged at `sha-4d2978d…`. No database migration was involved.

- Before: hot backup `/Volumes/Tarismo/backups/dablo-refresh/20261206T150641Z/`, restore
  verified by `verify-backup.sh`; its `ROLLBACK.md` undoes this rollout. On the VM:
  `compose.yaml.pre-keepers`, `Caddyfile.pre-keepers`.
- Changed on live: the nine image tags; `VITE_RNNOISE_WORKLET_CDN_URL=https://dablo.kildall.ar/rnnoise/`
  on the web container; the Caddy `@autumn_tags` rule removed (the server sends absolute
  redirects again).
- Checked on live: `/api/` reports `invite_only: true`; sign-up without or with a wrong
  invite is refused (`MissingInvite`, `InvalidInvite`); the two existing
  `registration_invites` are listed; an invite was created and revoked with the CLI;
  `/admin/invites` and `/users/lookup` answer 401 without a session; an attachment loads
  through the 308 redirect with the Caddy rule gone; websocket upgrade 101; the RNNoise
  worklet and wasm are served; the login and sign-up pages render in a headless browser
  with no page errors, and sign-up shows the invite field.
- Not checked on live (covered on the test stack only): calls, screen share, friends
  features, the Instance Admin page as a logged-in admin, the desktop app.

### Left for the owner

- Merge to `main` (moves `:latest` on all images and drafts desktop release 1.6.1), then
  the Windows, macOS and Wayland hand checklists above before publishing the release.
  Installed desktop apps (1.1.13) keep loading the new web client in the old shell until then.
- Brand assets: the web client still says "Stoat" and the call sounds are placeholders.
- Decisions taken without review, to confirm or overrule: the desktop app grants
  microphone, camera, clipboard and screen capture to the connected server without a
  prompt; plan 5's "Decisions for the owner to confirm" list (including `http://` servers
  and no Intel Mac build); remote share audio is audible by default; no frame-rate control
  on the settings page (it is in the share dialog); keyboard focus rings kept.
- A few commits carry a wrong co-author trailer; history was not rewritten.
- Known and parked: about 1 in 60 first call joins dropped at once (a single retry was
  added, proven by unit tests only); the LiveKit SDK can sit in "Reconnecting" for minutes
  when the network silently drops every packet; the admin invites page looks up each
  creator one by one, slow on long lists.
- Teardown when the test stack is no longer wanted: `teststack/destroy.sh`, the
  `dablotest-caddy:local` and `dablotest-e2e-peer:local` images, the AdGuard rewrite on
  `10.0.10.10` and `10.0.10.11`, the `pre-refresh` git tag and `:pre-refresh` image tags,
  the `refresh/*` branches and `/Users/pedro/dablo-wt` worktrees.
- Voice for remote users (TURN) is the separate second project and has not been started.

## Dablo rebrand

Built on branch `dablo-rebrand` (design: `docs/superpowers/specs/2026-12-07-dablo-rebrand-design.md`; how it works: `brand/README.md`). Left for the owner:

- **Rollout to live, web: done 2026-12-07** on the owner's instruction. Live web runs `sha-e7cfd2705073c878fc4442c8e812e00f06138db0` (the build the brand guard passed on the test stack, with the login art). Only the web tag changed; the file before it is `/opt/compose/dablo/compose.yaml.pre-rebrand` on the VM. Checked on live: the web container is up, the login page title is `Dablo`, `/api/` answers. Not checked on live in a browser.
- **Merged to `main` and desktop 1.6.2 published: done 2026-12-07** on the owner's instruction (`main` = `3afdd6abf`; release `v1.6.2`, the first one named Dablo). Live web is `sha-e12541bf6912594aa045250b938412b35ecb6cd6` (title bar shows the mark). The old-Windows-install update test was not run before publishing: if an installed 1.6.1 stops starting after it updates, uninstall it and install `dablo-setup.exe`.
- **Rollout to live, server: open.** The next server image carries the four email templates. This branch has not built server images.
- **Order:** roll out web before any renamed desktop release. The new desktop app creates only `dablo-virtual-source`; a web client without the brand rules (old Dablo web, or another Stoat server added in the server selector) will not find the virtual microphone on Linux.
- **Merge to `main`.** The Squirrel `iconUrl` points at `main` on GitHub, so it resolves only after the merge. The merge also moves `:latest`. `DABLO_DESKTOP_BUILD` is 2 (bumped 2026-12-07 for the renamed release; tag `v1.6.1` is the previous one), so the `Desktop` run on the merge builds and drafts release `v1.6.2` (`scripts/desktop/version.sh` prints 1.6.2). The draft is not published by the run: publish it only after the Windows test below. `dablo-rebrand` is out of the branch list in `docker-web.yml` (removed 2026-12-07): pushes to this branch no longer build web images, so build any later change to the branch on the Pi or with `workflow_dispatch`.
- **Desktop release.** The application id is new (`ar.kildall.Dablo`), so users install fresh and log in again. Not tested on Windows or macOS: the installer, the icons in a real `.app` and `.exe`, `dablo://` registration, the Windows notification id. Only the Linux arm64 build was run.
  - Before publishing it, test updating an OLD installed Windows build from the feed. Squirrel may unpack the `Dablo` package under the old install root, whose stub launches `stoat-desktop.exe`, leaving an app that does not start. If so, users must uninstall first.
  - The installer's copyright line is upstream's ("Copyright (C) 2025 Revolt Platforms LTD"), kept on purpose (AGPL).
  - The Linux virtual audio devices are now `dablo-virtual-sink` / `dablo-virtual-source`; the web client accepts the new and the old `stoat-virtual-source`, so old desktop builds keep screen-share audio until reinstalled.
- **Known, not visible (upstream behaviour):** the client still sends hidden requests to Stoat-run hosts: `geo.revolt.chat` (AgeGate; with `throwOnError`, an outage there could break mature channels), `static.stoat.chat` (Unicode emoji images), `cdn.revoltusercontent.com` (custom-emoji preview in the editor).
- **Emails:** the production-mode templates (`*.html`, `*.txt`) still name Stoat; only the whitelabel ones, which a non-production instance sends, were cleaned.
- **Web rollback:** rolling the web image back to a pre-rebrand build drops the one-time-move marker from users' stored theme, so a later re-rollout moves them again and overwrites a deliberate switch back to Inter or round avatars.
- **Guard weaknesses to tighten later:** fixed 1500 ms sleeps on the settings pages; the status-dot check cannot fail.
- **Open owner decisions:**
  - the ring on the chosen colour swatch;
  - items removed in the wording task, easy to restore: the changelog popup and "What's New", `/discover` and the server settings Discover entry, the loading-screen troubleshooting button, the spam-error support link, Gifbox "Learn more", the MyBots documentation entry.
- Inflected "Stoat" and leftover "Revolt" in translations are rewritten to Dablo in `msgstr` only (`name-po-inflected`; the forms are pinned in `brand/test/name.test.mjs`).
