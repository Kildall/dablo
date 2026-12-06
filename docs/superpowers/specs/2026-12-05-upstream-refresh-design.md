# dablo upstream refresh — design

Date: 2026-12-05. Status: awaiting owner approval.

## Intent

dablo is a private, invite-only chat instance (`dablo.kildall.ar`) built from the
open-source Stoat platform (formerly Revolt). The repo `Kildall/dablo` is a monorepo that
was created on 2026-02-10 from a snapshot of upstream and has had no upstream changes
since. The owner wants every upstream feature added since then, while keeping dablo's own
work **wherever dablo's version is better than upstream's**. Where upstream is equal or
better, upstream wins.

A second project (making voice calls and screen sharing connect reliably for remote
users) follows this one and is out of scope here.

## Goals

- All components run on current upstream releases (pinned below).
- Every feature in the verdict table is in the state the table says.
- The next upstream update is a merge, not a re-port: upstream stays a tracked source.
- The live instance keeps all its data: accounts, messages, files, registration invites.
- The live stack is not touched until a trial against a copy of the live database passes.

## Non-goals

- Fixing remote voice connectivity (TURN, public media address, LiveKit network config).
  The deployed LiveKit config and published ports stay exactly as they are today.
- The vendored `android/` and `ios/` trees. They were imported once and never changed;
  they stay in the repo untouched and are not updated or built.
- New features beyond the verdict table.

## Anti-goals

- Any data loss, or a cutover with no way back to the current version.
- New images reaching the live stack before cutover. The live compose file uses
  `ghcr.io/kildall/dablo-*:latest`, and the current CI pushes `:latest` on every push to
  `main`. Nothing from this work may be pushed as `:latest` before cutover.
- Carrying a fork implementation where the review found upstream's better, just because
  it already exists.
- A long-lived divergence in files upstream rewrites often, when the same result is
  possible as a small addition.

## Current state

Repo (`main`, 266 commits):

| Dir | What | Upstream source | Snapshot it started from |
|---|---|---|---|
| `server/` | Rust backend, v0.11.0 | `stoatchat/stoatchat` | commit `ba798490` |
| `web/` | SolidJS client | `stoatchat/for-web` | commit `32dae942` |
| `desktop/` | Electron app, 1.1.13 | `stoatchat/for-desktop` | commit `a162219` |
| `livekit/` | LiveKit server (Go) | `stoatchat/livekit-server` | unmodified apart from deleted CI files |
| `config/`, `docker-compose.yml`, `.github/workflows/`, `push-images.sh` | dablo-only glue | none | n/a |

The first commit (`6b00fcd`) was not pure upstream: it already contained dablo changes
(about 165 web files). dablo's true delta is therefore `<snapshot commit>..main`, not
`6b00fcd..main`. The fork also vendors `web/packages/stoat.js` and
`web/packages/js-lingui-solid`; upstream has since moved the SDK into
`packages/client/src/lib` and uses `@lingui/solid` from npm.

Live deployment (documented in `~/docker/CLAUDE.md`, which must be read before touching
the host): a Docker Compose stack at `/opt/compose/dablo/compose.yaml` inside a Colima VM,
data under `/opt/stacks/dablo/` (about 484 MB), images `ghcr.io/kildall/dablo-*:latest`
created 2026-05-31, public access through its own Cloudflare tunnel. The VM has 4 GB RAM
and is already using swap, with roughly 1.2 GB available.

## Target versions

| Component | Pin |
|---|---|
| server | `stoatchat/stoatchat` tag `v0.16.5` |
| web | `stoatchat/for-web` tag `stoat-for-web-v0.18.3` |
| desktop | `stoatchat/for-desktop` tag `v1.6.0` |
| livekit | `stoatchat/livekit-server` tag `v1.9.14` |

## Approaches considered

1. **Fresh upstream plus a keeper list (chosen by the owner).** Replace each component
   with clean upstream at the pinned tag and re-add each kept item as its own change.
   Dropped items are simply never added. Matches the review finding that upstream rewrote
   nearly every file dablo's work lives in, so almost nothing merges.
2. **Three-way merge of upstream into the current tree.** Keeps history, but conflicts in
   every rewritten file, and every dropped item must be removed by hand afterwards.
3. **Stay on the fork and pull upstream features in one by one.** Ruled out: more than
   800 upstream commits, including database migrations and upstream absorbing the
   `authifier` login library into the server.

## Repo shape (my call)

Work happens on branch `upstream-refresh`, branched from `main`. On it:

- `server/`, `web/`, `desktop/` and `livekit/` are removed and re-added with
  `git subtree add` from the upstream repos at the pinned tags, so a later
  `git subtree pull` merges the next upstream release. History is not squashed away from
  `main`; the old implementations stay reachable for reference while porting.
- `web/packages/solid-livekit-components` is a git submodule upstream (from
  `revoltchat/solid-livekit-components`, currently commit `a67176d`). dablo patches it,
  so it is vendored as its own subtree at that commit.
- Upstream's `web/packages/client/assets` submodule points at a private Stoat host and is
  not fetchable. The builder must find how upstream's own Dockerfile copes without it and
  supply dablo's branding assets (the current tree has them) accordingly.
- `web/packages/stoat.js` and `web/packages/js-lingui-solid` are not carried forward.
  dablo's SDK additions move to `web/packages/client/src/lib`.
- dablo-only glue (`config/`, `docker-compose.yml`, workflows, `push-images.sh`,
  `CLAUDE.md`) stays and is updated.
- Each kept feature is one commit or a short series, named for the feature, so the
  keeper list stays readable and each can be dropped later if upstream catches up.

## Verdict table

Decided by an adversarial review: for each area one reviewer argued for dablo's version
and one for upstream's, both from the code. "Keep" means dablo's behaviour, re-implemented
on upstream's current code unless marked "as-is". File references are to the current
`main` for dablo code.

### Call UI (web)

| Item | Verdict | Notes for the builder |
|---|---|---|
| Split view: call above chat, draggable divider, ratio persisted | Keep | Rebuild on upstream's call card (`VoiceCallCard.tsx`, layout in voice state). `SplitPanel.tsx` and the `panelSizes` store additions carry over as-is. Fix: divider is mouse-only, use pointer events; the Messages block is triplicated in `TextChannel.tsx`, don't reproduce that. Upstream's collapse and fullscreen modes stay available. |
| Fit-all participant grid and compact tiles | Keep, inside the split pane only | Algorithm at `VoiceCallCardActiveRoom.tsx:141-235`. Outside the split pane use upstream's grid. |
| Focused view | Take upstream | |
| On-tile screen share volume slider and mute; poor-connection icon | Keep, added to upstream's `ParticipantTile.tsx` | Keep upstream's screen-share-aware context menu. Do not add a speaking border to screen shares. |
| `CallMessagesPanel` | Drop | Dead code. |
| Header call button, double-click join, status icons | Take upstream | |

### Screen share (web + desktop)

| Item | Verdict | Notes |
|---|---|---|
| Quality options | Hybrid | Add 1440p, 4K and 15/60 fps choices to upstream's quality framework, gated by the server `video_resolution` limit as upstream's are. Keep upstream's capture code (`restrictOwnAudio`, track-ended cleanup, content hint). |
| Change quality mid-share | Keep the button | Implement on upstream's `applyScreenShareConstraints` on the live track. No stop-and-restart. |
| Desktop picker | Hybrid | Upstream's main-process handler and IPC contract, extended to send window thumbnails; upstream's picker modal shows them. Add a sender-origin check. |
| Per-share volume and mute storage | Take upstream | Patch two upstream flaws: volume 0 becomes 100% (`|| 1.0`), and shares default to muted. Default is audible. Verify the reviewer's suspicion that an unmuted share is forgotten after reload, and fix if true. |

### Voice engine

| Item | Verdict | Notes |
|---|---|---|
| Auto-reconnect after disconnect | Keep the behaviour, rewrite | Build on upstream's `connect()` with its `isCurrent()` guards, wake lock, and persisted `micOn`/`deafen`. Capped retries with backoff that actually apply; a muted user stays muted. First confirm the two bugs the review reported in dablo's version (attempt counter reset by `#cleanup()`; mic forced on after reconnect) so the tests cover them. Needs tests alongside upstream's `state.test.ts`. |
| Voice token lifetime (dablo: 6 h, upstream: 10 s) | Take upstream's 10 s | Confirm by test that reconnects work with it. If SDK-level reconnects fail with 10 s, stop and raise it with the owner; do not silently lengthen. |
| Leak fixes in solid-livekit-components hooks (`onCleanup`, `batch`) | Keep as-is | Patch on the vendored subtree; take upstream's livekit-client version. |
| `adaptiveStream` + `dynacast` | Keep | Check against upstream's 720p encoding defaults. Do not carry the `musicHighQuality` preset. |
| Shared `BoostAudioContext` | Keep | Fix: `setSinkId` before the context exists is lost. |
| Connection quality hook | Keep as-is | |
| Incremental audio subscriptions | Take upstream | Remove its two `console.info` calls. |
| Noise suppression | Take upstream's `VoiceProcessor` | The RNNoise worklet must be served by dablo itself, not an external CDN. |
| Sounds | Take upstream's `SoundController` | Add playback through the selected output device. |

### Registration invites, admin, login (server + web)

| Item | Verdict | Notes |
|---|---|---|
| Invite validation at sign-up | Hybrid | Put dablo's rules (revoked, expiry, max uses, claim history) inside upstream's native `routes/account/create_account.rs`, using upstream's typed `MissingInvite`/`InvalidInvite`. Keep the `registration_invites` collection and model unchanged so existing invites keep working. Remove the throwaway-authifier-invite trick and the `invite_only = false` override. Fix: claim must be atomic with the limit and expiry checks, so concurrent sign-ups cannot exceed `max_uses`. Add tests. |
| `/admin/invites` routes, Instance Admin settings page, create-invite modal | Keep | Mostly new files. DELETE should soft-revoke, matching the CLI. SDK methods go in `src/lib/Client.ts` using the typed API client, not raw `fetch`. |
| Admin CLI (`cli.rs`): user promote/demote/list-admins, invite create/list/revoke | Keep all | Share invite-creation logic with the route. |
| Sign-up form | Take upstream | It sends the same `invite` field. |
| Auth error messages | Take upstream + patch | Add strings for `InvalidInvite`, `MissingInvite`, `Blacklisted`; suppress the "Cancelled" error on MFA cancel. |

### Friends and social

| Item | Verdict | Notes |
|---|---|---|
| Add Friend live preview + `GET /users/lookup` + rate-limit bucket | Keep the preview on upstream's form | Endpoint changes (my call): reject bot callers; client calls it only when both name and a complete tag are present, not per keystroke. Keep the dedicated bucket. |
| Friend request toasts with Accept/Reject, OS notification | Keep | Build on upstream's Snackbar, extended to two actions. No parallel toast system. |
| Desktop badge count | Keep, fixed | Pending requests plus unreads, not pending only. |
| `flashFrame` IPC | Keep | Stop flashing on focus. |
| `/friends` as home; Home button | Keep | Keep upstream's return-to-last-path after login. |
| Friends empty state, Message quick action | Keep | Drop the fake "call" button. |
| Invite to Server submenu | Keep as-is | Insert into upstream's `UserContextMenu`. |
| `userRelationshipChanged` SDK event | Keep | In `src/lib/events/v1.ts`. Do not carry delete-user-on-None. |
| Group DM selection mode | Nothing to do | Already deleted on `main`. |

### Desktop

| Item | Verdict | Notes |
|---|---|---|
| Server selector, Switch Server (tray, shortcut, preload), auto-connect, per-server session partitions, origin-locked navigation | Keep (my call; owner may drop it if dablo is the only server) | `serverStore.ts`, `serverManager.ts`, `selectorPreload`, `selector/` carry over. Rebuild window handling on upstream's `window.ts`/`main.ts` so upstream's window-state restore, start-in-tray, shortcuts, deep links, badges and screen picker keep working. Fix: `will-navigate` allows any `file://`; macOS `activate` ignores auto-connect; show the auto-connect toast without injecting script into the remote page. |
| Permission handlers | Keep | Add an origin test to the check handler. |
| Auto-update source, CI | Hybrid | dablo's repo as update source and dablo's workflow; upstream's Linux handling, update notification and packaging targets. |
| Everything else in upstream 1.2 to 1.6, Electron 44 | Take upstream | |

### Settings, removals, build

| Item | Verdict | Notes |
|---|---|---|
| Settings | Simplify | Compact mode moves to Appearance; upstream's Advanced page gets translated strings and loses the admin-panel checkbox. No developer-mode switch. |
| Admin panel links (`admin.stoatinternal.com`), `advanced:admin_panel` | Remove | Five menus including `GifboxContextMenu`. |
| Stripe deps and subscriptions UI | Remove | |
| Legacy component folder purge; Revolt URL cleanup | Drop | |
| Autumn absolute redirect URLs | Keep | Three sites in upstream's `autumn/src/api.rs`, keeping `safe_filename`. |
| BCP 47 locale fix, legacy app button, `voso_legacy` | Take upstream | Delete the two leftover TOML lines. |
| Server image build (`server/Dockerfile` with cargo-chef, `docker-bake.hcl`), GitHub workflows | Keep, updated | Add `libdav1d` and whatever else v0.16.5 needs; keep the no-`-j 10` OOM fix. |
| Web image | Take upstream's `Dockerfile` + `docker/inject.js` + `env.ts` | Loses "web container reads `Revolt.toml`"; the compose file supplies the env vars instead. |
| Root `docker-compose.yml`, `config/`, `push-images.sh` | Keep, updated | New required settings and services for v0.16.5 (gifbox replacing Tenor, RNNoise worklet URL, env-var config). |

## Build, trial and cutover

**Images.** Branch builds push `ghcr.io/kildall/dablo-*` under a tag that is not `latest`
(for example `refresh-<sha>`). The workflow change that makes this true is the first
thing built. `:latest` moves only at cutover.

**Before anything touches the host.** Record the digests of the images currently running
and tag them (for example `:pre-refresh`) so rollback does not depend on `:latest`.

**Backup.** `mongodump` of the live database and a copy of `/opt/stacks/dablo/` (MinIO
data, `Revolt.toml`, `Caddyfile`, `livekit.yml`) plus `/opt/compose/dablo/`, stored off
the VM on `/Volumes/Tarismo`. Verified by restoring the dump into a scratch Mongo.

**Test stack.** Runs on the Raspberry Pi (`dietpi@10.0.10.4`; read `~/docker/pi/CLAUDE.md`
first), not on the Colima VM: the Pi has about 5 GB of memory available against the VM's
1.2 GB, and a problem there cannot take down the VM that serves home DNS and Home
Assistant. CI already builds arm64 images.

- A compose project `dablo-test` in the Pi's `/opt/compose`, on its own network: scratch
  Mongo loaded from the live dump, its own Redis, RabbitMQ and MinIO (empty; old
  attachments will not load), the new server, web and LiveKit images, and Caddy serving
  HTTPS. No Cloudflare tunnel, no outbound email, no push notifications: the copy holds
  real accounts and must not be able to contact real users.
- The new server applies its migrations to the copy.
- **Driven by Claude through a Playwright container** on the same network: two or three
  headless Chromium clients (plus Firefox for at least one call) with fake microphone,
  camera and screen-capture devices. Scripts log in as test accounts created through the
  invite flow, and save screenshots for review. Media is asserted from WebRTC statistics
  (packets actually received), not from UI state alone.
- **Reachable by the owner** at a LAN-only name, `dablo-test.kildall.ar`, served by the
  test stack's own Caddy at `10.0.10.91` (not through NPM, so NPM's config is not
  touched), with LiveKit on `10.0.10.92` and the scripted browsers on `10.0.10.93`. The
  name needs one AdGuard rewrite, added only on the owner's go-ahead; the scripted
  clients do not depend on it.
- The copy contains real messages. It stays on the Pi and is deleted, with its volumes,
  when the work is done.

Pass criteria:

- Migrations finish without error; existing accounts, messages, servers, friends and
  registration invites are present.
- Registration works with a valid invite and fails without one, with an expired one and
  past `max_uses` (including two simultaneous sign-ups on a one-use invite).
- Every "Keep"/"Hybrid" web row is exercised by a script: call with split view and grid,
  screen share at each quality tier, mid-share quality change without the viewers'
  stream dropping, per-share volume, friend request toasts, lookup preview, admin pages.
- Reconnect: a client's network is cut and restored mid-call (disconnecting its
  container from the network); it returns to the call, still muted if it was muted.
  This is run with the 10-second token and settles that decision.

What the test stack cannot show: whether remote users behind restrictive NATs can
connect. Every client here is on the same network as LiveKit. That is the follow-up
project.

**Desktop testing.** Selector, auto-connect and window logic: the Linux build under a
virtual display in a container, driven by Playwright's Electron support, pointed at the
test stack. macOS: the arm64 build installed and launched on this Mac mini. Windows,
including auto-update from an installed 1.1.13: needs the owner's Windows machine, once,
before the release is announced.

**Cutover.** Announced to the owner beforehand; needs the owner's go-ahead at the time.
Stop the live stack, take a final backup, deploy the new compose and images, start,
verify with the same checks. The owner's deployed compose differs from the repo's
(LiveKit publishes no ports; `livekit.yml` is an older, hand-edited version). Those
LiveKit differences are preserved as deployed: only the image and whatever v1.9.14
strictly requires change. `~/docker/colima/compose/dablo/compose.yaml` (the homelab git
copy with secret placeholders) is updated to match.

**Rollback.** Stop the stack, restore the Mongo dump and data directory from the final
backup, restore the old compose file, start on the `:pre-refresh` images. Rehearsed once
during the trial phase, at least for the database restore.

**Desktop app.** Released from dablo's repo after cutover. Existing installs auto-update
from `Kildall/dablo` releases; the released version must be higher than the installed
1.1.13, and the update must be tested from an installed 1.1.13 build before publishing
widely.

**Versioning.** The repo's `CLAUDE.md` requires a patch bump of the affected component
(version file plus `.release-please-manifest.json`) whenever deployment-related files
change, with Conventional Commits. That rule still applies. After the subtree swap each
component carries upstream's version number; the builder keeps dablo's numbering
monotonic for the desktop app (auto-update depends on it) and updates `CLAUDE.md` itself,
which describes the old layout (vendored `stoat.js`, `js-lingui-solid`, the
`Revolt.toml`-reading web container).

## Answers to builder questions (checked 2026-12-05)

- **Nothing auto-pulls images on the host.** No watchtower or similar, no `pull_policy`,
  no cron pulls. Moving `:latest` is therefore not itself a deployment, but the rule
  stands: `:latest` moves only at cutover. The new live compose pins the tested tag, not
  `:latest` (my call).
- **Desktop auto-update.** `Kildall/dablo` is public. The latest release is `v1.1.13`
  with macOS arm64, Windows and Linux builds. `desktop.yml` has no signing step, so macOS
  auto-update has very likely never worked (it requires signed builds) and Linux has no
  updater. Plan on: Windows updates itself; macOS and Linux users reinstall by hand from
  the release page. Adding signing is out of scope. Which platforms users actually run is
  an open owner question; it changes only how the release is announced.
- **Versions and tags (my call).** Inside subtrees, do not bump upstream's version files
  or release-please manifests: that would conflict on every future subtree pull. dablo's
  own release number lives outside the subtrees. The desktop release version is
  upstream's version plus a dablo build suffix that sorts above 1.1.13 and above earlier
  dablo builds of the same upstream version; the builder picks the exact form and
  confirms the Windows updater accepts it before release. Tags stay `v<version>` for
  desktop, since existing installs look for that. The versioning section of `CLAUDE.md`
  is rewritten to say this.
- **GIFs (my call).** The live config has no Tenor or Gifbox key today, so the GIF picker
  is not a working feature being lost. Ship without a third-party Gifbox key: keep the
  self-hosted `gifbox` service only if upstream web 0.18.3 can be pointed at it by URL,
  otherwise leave the picker non-functional as it is now. Do not sign up for an external
  service on the owner's behalf.
- **dablo behaviour the verdict table does not name.** Default is neither silent drop nor
  silent keep. `config/` values are dablo-owned and carry over (for example the 4K
  `[features.limits]`). For code, the builder's first task is a list of every dablo
  change between the snapshot commits and `main` that no table row covers; the list goes
  to the owner in one batch before the trial. Small correctness fixes that still apply
  to upstream's code (for example the `inert` overlay fix) may be re-applied and listed.
- **What "exercised once" means.** Three levels:
  1. Automated: unit and integration tests for every rebuilt piece that can have them
     (reconnect logic, invite claim, lookup endpoint, quality gating).
  2. Test stack, scripted: everything in its pass criteria, voice and screen share
     included.
  3. By a person: Windows desktop auto-update, and anything the owner wants to see for
     themselves at the LAN address.

## Owner answers (2026-12-05)

- Testing: build a test stack that Claude can drive itself (see Test stack).
- Desktop platforms: mostly Windows; macOS must also work. So the macOS build is built,
  installed and launched as part of testing. macOS auto-update needs Apple Developer ID
  signing, which the repo does not have: without it macOS users install new versions by
  hand and see the unsigned-app warning. Adding signing needs the owner's Apple
  developer account and is not assumed.

## Additions after plan 1 started (2026-12-05)

- **Owner decisions on unlisted changes** are recorded at the top of
  `2026-12-05-unlisted-changes.md`. They add three kept items to the verdict table: the
  hide/show panel buttons (Call UI), the camera button extras (Call UI), and dablo's
  sign-up auto-login (which overrides the "Sign-up form: take upstream" row for that one
  behaviour: upstream's form, plus dablo's skip of the email screen when an invite was
  used). They also keep dablo's flattened corners on the call button group, and narrow
  the Settings row to "upstream's sidebar, minus the Donate entry".
- **Web snapshot base** is upstream commit `e40d30c94` (about 2025-11-19), not `32dae942`.
  dablo's real web delta is 426 paths.
- **LiveKit version wording.** `v1.9.14` is stoatchat's release tag; the binary built
  from it reports LiveKit `1.13.4`.
- **Live `invite_only` is `true`** while `config/Revolt.toml` in the repo says `false`.
  After the refresh that key is the real switch, so the repo value is set to `true` in
  plan 2 and checked again at cutover.
- **Test stack as deployed:** real Let's Encrypt certificate for
  `dablo-test.kildall.ar`; Redis is `redis:7-alpine` (KeyDB crashes on the Pi 5's 16K
  memory pages; live also runs plain Redis); AdGuard rewrite
  `dablo-test.kildall.ar → 10.0.10.91` exists on both resolvers and is removed with the
  stack in plan 6.
- **Live MongoDB is a standalone node** (`rs.status()` → NoReplicationEnabled, URL
  `mongodb://database`), while server v0.16.5 uses transactions and the trial ran on a
  single-node replica set (`--replSet rs0`, `?replicaSet=rs0`). Cutover (plan 6) must
  convert the live Mongo to a single-node replica set in place and change the URL, and
  must rehearse exactly that: an in-place upgrade of a copy of the live data directory,
  not only dump-and-restore.
- **Owner of the "Keep, updated" glue row** (root `docker-compose.yml`, `config/`,
  `push-images.sh`, `.env.example`, `README.md`, root `CLAUDE.md` rewrite): plan 6,
  except `config/Revolt.toml` (plan 2).
- **Merging `upstream-refresh` to `main` is a release event**: all three image workflows
  move `:latest` on ten images and the desktop workflow builds a (now draft) release.
  Merge only at cutover.
- `checks.yml` and `repo-tests.yml` must gain `main` in their push triggers at cutover;
  `:refresh` tags go stale after it.

## Left to the builder

- Order of work within each component, and commit granularity.
- Exact UI of rebuilt pieces, following upstream's current component and icon
  conventions (`Symbol` icons, `@lingui/solid/macro`, `@stoat/lib`, the modal registry).
- Any upstream setting newly required by v0.16.5 or web 0.18.3 that this document does
  not list.

## Calls made here that the owner did not explicitly decide

- Keep the desktop server selector.
- Voice token lifetime back to 10 s, pending a reconnect test.
- Lookup endpoint: block bots, look up only on a complete name and tag.
- Keep the admin CLI's invite subcommands.
- Drop the developer-mode switch; keep compact mode in Appearance.
- Take upstream's web image, losing the `Revolt.toml`-driven web config.
- `android/` and `ios/` left untouched.
- LiveKit network config left exactly as deployed, for the follow-up voice project.
