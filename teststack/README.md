# Pi test stack

Throwaway copy of the dablo stack for validating the upstream refresh. It runs
on the Pi (`dietpi@10.0.10.4`) as compose project `dablo-test`, against a copy of
the live database, at `https://dablo-test.kildall.ar` (Caddy at 10.0.10.91,
LiveKit at 10.0.10.92; 10.0.10.93 is reserved for the Playwright runner, 10.0.10.94 for
its second browser host `e2e-peer`).

It cannot reach real users: no pushd, no tunnel, no gifbox, SMTP/captcha/push/Sentry
empty, VAPID keys blanked, no TURN/STUN, no host-published ports.

- `./deploy.sh [--tag TAG]` renders and deploys (default tag `refresh`). On first run it
  generates secrets into `/opt/compose/dablo-test/.env` (0600) and reads
  `files.encryption_key` and `CLOUDFLARE_API_TOKEN` from the live stack on the VM.
- `TEST_INVITE_ONLY=true ./deploy.sh` turns on registration invites (default `false`).
- Invite scenarios (needs `TEST_INVITE_ONLY=true`):
  `eval "$(teststack/invites-prepare.sh)" && teststack/e2e/run.sh --project=chromium specs/invites.spec.ts`.
  `invites-prepare.sh` creates fresh `e2e<epoch>…` codes with the admin CLI in `dablotest_api`
  and prints `export E2E_INVITE_{VALID,ONCE,EXPIRED,REVOKED}=…`. A run uses up `E2E_INVITE_ONCE`,
  so run the prepare step again before each run (e.g. before `--project=firefox`). Without the
  four variables or with `invite_only` false the spec skips. Afterwards run `./deploy.sh` again
  to restore `invite_only = false` for the other specs.
- `./deploy.sh --render-only DIR` renders locally from `TEST_*` environment variables
  (used by `tests/teststack/config.bats`).
- `./destroy.sh` removes containers, network, `/opt/stacks/dablo-test` and
  `/opt/compose/dablo-test` after you type `destroy`.

Data in `/opt/stacks/dablo-test/{mongo,minio}` is where a copy of the live database and
uploads goes. Switch the Caddy site block to `tls internal` if reusing the Cloudflare
token is unwanted. The images are public on ghcr.io; the Pi pulls them anonymously.

- `./load-dump.sh <backup-dir>` stops `api events crond voice-ingress autumn january`, drops
  db `revolt`, restores `<backup-dir>/mongo.archive.gz` and starts them again; the API runs
  upstream's migrations on boot.

## Second browser host for network cuts (`e2e-peer`)

`e2e/run.sh` also starts `e2e-peer` (compose profile `e2e`, image `dablotest-e2e-peer:local`
built from `e2e/peer/Dockerfile`) before the run and removes it on exit, also on failure.
It is a Playwright Chromium server on the LAN at `10.0.10.94` (`02:42:0a:00:0a:5e`), so a
client in it reaches Caddy and LiveKit like a real one. Specs drive it through
`e2e/lib/peer.ts` (`peerInCall` fixture: A local, B on the peer).

It can cut its own network for real: `POST /net/cut` drops all its traffic to and from
`10.0.10.91` and `10.0.10.92`, `POST /net/loss?percent=1..90` drops that share of packets
each way, `POST /net/refuse` refuses its traffic to them at once (TCP reset, ICMP
unreachable: an outage that fails fast instead of timing out), `POST /net/restore` removes
the rules, `GET /net` reports `up`, `cut`, `loss` or `refuse`.
The rules are iptables (nf_tables backend) in chain `E2E_NETCUT` inside the peer's own
network namespace (`cap_add: NET_ADMIN`, not privileged); nothing changes on the Pi host.
Browser offline emulation would not do, because WebRTC media bypasses it.

Control runs over `dablotest_e2ectl` (`172.31.93.0/29`, bridge, `internal: true`): the
runner is `172.31.93.2`, the peer `172.31.93.3` (`E2E_PEER`). The bridge has no gateway, so
a cut leaves the peer no other way to the stack while the runner keeps control. The browser
server (`:3000/pw`) and the network API (`:3001`) listen only on `172.31.93.3`.

Two Chromiums with `shm_size: 1gb` each are heavy for the Pi: check `free -m` first.

## Results (2026-12-06, v0.16.5, tag `refresh`)

Backup `/Volumes/Tarismo/backups/dablo-refresh/20261206T011812Z` (revision 50) loaded into
the copy. Migrations 50 to 54 ran with no error; log ends
`Migration complete. Currently at revision 55.`; `db.migrations.findOne().revision` is `55`.
Revision 52 is skipped by upstream ("Discover endpoints").

| collection | dumped | after |
|---|---|---|
| accounts | 20 | 20 |
| users | 13 | 13 |
| messages | 125 | 125 |
| servers | 2 | 2 |
| channels | 17 | 17 |
| server_members | 6 | 6 |
| registration_invites | 2 | 2 |
| invites -> account_invites (migration 50) | 6 | 6 |
| audit_logs (new, migration 51) | - | 0 |

All other collections match their dumped counts. Replica set `rs0` is still primary after
the restore.

Fixes found by the first real deploy: Caddy image is built from `Dockerfile.caddy` (the Pi's
builder does not support `dockerfile_inline`, and the go cache must be cleaned in the same
layer); Redis is `redis:7-alpine` (KeyDB's jemalloc aborts on the Pi 5's 16K pages); Caddy
strips the `/api`, `/ws`, `/autumn`, `/january` prefixes like the deployed live Caddyfile (the repo's `config/Caddyfile` does not strip prefixes).

TLS: Caddy obtained a real Let's Encrypt certificate for `dablo-test.kildall.ar` by Cloudflare
DNS challenge on first start (no `tls internal` needed). Entry point from the Mac:
`/api/` returns `revolt` 0.16.5, `invite_only` false, `ws` `wss://dablo-test.kildall.ar/ws`;
`/` returns 200; a WebSocket upgrade on `/ws` returns 101.

## Results: invites, admin CLI, autumn redirect (2026-12-06, plan 2 server keepers)

Deployed with the keeper server images (web and LiveKit stayed on `refresh`):
`TEST_INVITE_ONLY=true teststack/deploy.sh --server-tag sha-cd6d2d32955fa8e46f4c2941df44aef618776247`.
`/api/` then returned `0.16.5` and `invite_only` `true`; every `dablotest_*` service was up.
The API image's Cmd is `["./revolt-delta"]` with WorkingDir `/home/nonroot`, so the admin CLI
runs in the distroless image as `docker exec dablotest_api ./revolt-delta admin …`.

- `admin invite list` read the pre-existing documents from the live copy: the two live
  invite codes are listed `Fully Used` `1/1`. A third pre-existing `e2e-admin-…` test code
  was also there, `Fully Used` `1/1`.
- `specs/invites.spec.ts`, each run after a fresh `invites-prepare.sh`:
  - chromium: 6 passed, 0 skipped;
  - firefox: 6 passed, 0 skipped.

  The screenshots show these states:
  - expired, revoked and exhausted invites: the form is still showing, with the error under
    it (upstream's text is `Uncaught Stoat error: InvalidInvite`);
  - no invite: the form is still showing, and the invite field reads "Please fill out this field";
  - the race: the loser shows the form with the error, and the winner is in onboarding
    ("Choose a username").
- The other CLI commands, run on an `inv-…` e2e account:
  - `user promote` printed `Promoted user <id> to admin`;
  - `user list-admins` listed the account;
  - `user demote` printed `Demoted user <id> from admin`, after which `list-admins` no longer showed it;
  - `invite list` showed the run's codes as `Fully Used 1/1` (one-use), `Expired` and `Revoked`;
  - `invite revoke nope` exited 1;
  - `admin bogus` exited 2, with the usage text.

  Leftover e2e codes with remaining uses were revoked afterwards.
- The claim on the one-use invite: `times_used`, `claims.length` and `typeof claims[0].claimed_at`
  read `Long('1') 1 string`. mongosh prints the int64 counter as `Long('1')`; the
  pre-existing documents store the same type.
- The autumn redirect is absolute:
  `/autumn/attachments/<id>/original` returned
  `308 https://dablo-test.kildall.ar/autumn/attachments/<id>/<filename>`.
  The status is 308, not 301: axum's `Redirect::permanent` sends 308, as upstream and the
  pre-refresh code did. A filename containing `{` and `}` came back percent-encoded
  (`%7B…%7D.png`).

  Following the redirect returns 500 on this copy because the copy has no uploads: the MinIO
  bucket `revolt-uploads` is empty and only the database was restored.

Restored afterwards with plain `teststack/deploy.sh`: all images back on `refresh` (clean
upstream), `/api/` returns `invite_only` `false`, and `specs/smoke.spec.ts` passed 2/2 on
chromium. From then on the stack runs clean-upstream server images again, which have no admin
CLI, until this branch's images are merged and become `refresh`.

## Results: voice and screen share (plan 3, 2026-12-06)

Web image `ghcr.io/kildall/dablo-web:sha-7ce3010a2dc8fed9ba825411d4995ec2f6306193`
(server and LiveKit tag `refresh`), Playwright 1.65.2.

| Run | Spec | Result |
|---|---|---|
| `run.sh --project=chromium` (all specs) | smoke | 2 passed |
| | call | 2 passed |
| | peer | 1 passed |
| | reconnect | 3 passed |
| | screenshare | 6 passed |
| | callui | 13 passed, 1 skipped (Firefox smoke) |
| | noise | 1 skipped (needs `E2E_ALLOW_RNNOISE=1`) |
| | total | 27 passed, 2 skipped, 15.0 min |
| `E2E_ALLOW_RNNOISE=1 run.sh --project=chromium specs/noise.spec.ts` | noise | 1 passed |
| `run.sh --project=firefox` smoke, call, callui | | 4 passed, 14 skipped (Chromium only) |

Reconnects and the voice token: `reconnect.spec.ts` passed 3/3 with upstream's 10 s
token, which stays. The client resumes or rejoins with the token LiveKit refreshes
after joining (10 minutes); no `join_call` request was made during the cuts.

Deviations from the plan's expectations:
- `senderEncoding` reads the last (full-size) simulcast layer, not `encodings[0]`: screen
  shares publish two layers (q at a quarter of the bitrate, then the tier's own).
- `Source 5FPS` encodes at `maxFramerate` 30 (LiveKit's `ScreenSharePresets.original`);
  the 5 fps is a capture constraint.
- After leaving a call, "Join the voice channel" is the call card's preview, not a header
  button: the header button only shows when the card is hidden, never for a text channel
  with voice.
- `voice.preferredAudioOutputDevice` lives in IndexedDB (localforage), not localStorage:
  the sounds test seeds it on a blank same-origin page while the app is closed.
- The RNNoise worklet fetch shows neither as a page response nor in resource timing:
  `noise.spec.ts` records `AudioWorklet.addModule` and fetches the URL's status itself.
- Added `a frame-rate-only change mid-share reaches the sender` (not in the plan).
- The first pass found five web bugs (quality not reaching the sender, empty pane after
  leaving a layout, small focused tile in the pane, slider covering the share mute button,
  barely visible poor-connection icon); they were fixed before this run.

Known limits:
- The app-level room rebuild after a dropped call (`join_call` again) was not exercised:
  LiveKit's own resume covered every cut.
- The web image's call sounds are placeholders: without the brand assets
  (`web/packages/client/assets`), 13 of the 14 fallback sounds are the same file.
- Once in about 60 call joins on the Pi a join failed straight to "Disconnected" (no retry on a first
  join); a rerun passed.

## Results: reconnect review fixes (2026-12-06, later run)

Web image `ghcr.io/kildall/dablo-web:sha-aa4b3d3ca12efd1b6d1e6b7324184e033543f854`
(server and LiveKit tag `refresh`), checked on `dablotest_web` before and after each run.

| Run | Result |
|---|---|
| `run.sh --project=chromium` (all specs) | 27 passed, 2 skipped, 1 failed, 16.8 min |
| `run.sh --project=chromium specs/screenshare.spec.ts` (rerun of the failed spec) | 6 passed |
| `run.sh --project=chromium specs/reconnect.spec.ts -g rebuilt` on the previous image `sha-7ce3010a2…` | 1 failed, as intended |

Per spec in the full run: smoke 2, call 2, peer 1, reconnect 4, screenshare 5 of 6,
callui 13 (1 skipped, Firefox smoke), noise skipped. The one failure was the known
first-join flake below, in the fixture of `changing quality mid-share keeps the viewer's
stream` (client B's join went straight to a closed connection before any share started);
the spec passed 6/6 when rerun.

New scenario `a call the SDK gave up on is rebuilt: Mute pressed meanwhile is kept and the
camera returns` (`reconnect.spec.ts`) exercises the app's own rebuilt room, which the first
three scenarios never reach. B's network refuses (`POST /net/refuse`) until the SDK has
used up its retries (about 50 s) and the app starts its own attempt; B presses Mute at that
point; the network returns. Observed: Connected about 2 s after the restore with no user
action, one `join_call` by B (a rebuilt room, not a resume), A audible on B, B silent on A
and showing "Unmute", A's camera tile with frames and inbound video on B's new connection,
two tiles on each side, and B audible on A after unmuting. On the previous image the same
scenario fails at the Mute step (the click was lost while reconnecting).

A silent cut (`/net/cut`) cannot force the rebuild: with every packet dropped the LiveKit
SDK was still on its third resume attempt after 3 minutes (one of its requests waited
145 s for a connection timeout), and the call card read "Reconnecting" throughout. That
wait is inside livekit-client, before dablo's own reconnect loop and its 10 s limits start.

This supersedes the first known limit below.

## Results: merged tree, plans 2 to 5 (2026-12-06, branch `refresh/integ`)

Images built by CI from commit `28b2239296ed90f82509ad5844621a4e9b7f86c1` (plans 2, 4 and 5
with plan 3 merged, plan 5's Task 9 and the first-join retry):
`ghcr.io/kildall/dablo-{api,events,autumn,january,crond,voice-ingress}:sha-28b2239296ed90f82509ad5844621a4e9b7f86c1`,
`ghcr.io/kildall/dablo-web:sha-28b2239296ed90f82509ad5844621a4e9b7f86c1`, LiveKit
`ghcr.io/kildall/dablo-livekit:refresh` (digest `sha256:771a1aa8f075…8758`, clean upstream 1.9.14).
CI on that commit: `Upstream test suites` 47655846866, `Docker: Server` 47655846885,
`Docker: Web` 47655846860, `Desktop: branch build` 47655846869, `Repo tests` 47655846845, all green.
The image tags of every `dablotest_*` container and `/api/`'s `invite_only` were read before and
after each run below and did not change within a run.

| Stack | Run | Result |
|---|---|---|
| `invite_only=false` | `run.sh --project=chromium` (all specs) | 47 passed, 12 skipped, 0 failed, 21.6 min |
| | `E2E_ALLOW_RNNOISE=1 run.sh --project=chromium specs/noise.spec.ts` | 1 passed |
| | `run.sh --project=firefox` smoke, call, callui | 4 passed, 14 skipped (Chromium only) |
| | `scripts/desktop/pi-e2e.sh` (Linux arm64 build of run 47655846869) | 5 passed |
| `TEST_INVITE_ONLY=true` | `invites.spec.ts` chromium, after `invites-prepare.sh` | 6 passed |
| | `invites.spec.ts` firefox, after a new `invites-prepare.sh` | 6 passed |
| | `admin-invites.spec.ts` + `signup.spec.ts` chromium, after `make-admin.sh` | 4 passed |

Chromium full run per spec: add-friend 3, call 2, callui 13, friend-requests 6, home 4,
invite-to-server 1, peer 1, reconnect 4 (with the rebuilt-room scenario), removals 3,
screenshare 6, settings 2, smoke 2. The 12 skips are the specs that need the other stack mode
or flag: invites 6, admin-invites 3, signup 1, noise 1 (run separately, above), and callui's
Firefox smoke. No scenario is parked as `test.fixme`. No join failed in these runs, so the
first-join retry (`web/packages/client/components/rtc/firstJoinRetry.test.ts`) is covered by its
unit tests only.

Desktop live checks (`teststack/desktop-e2e/live/teststack.spec.ts`), packaged app version 1.6.1:
add by address; register, restart, still logged in; screen share through the picker dialog to
a browser viewer; single source without the picker; and two new checks:
- the picker dialog draws the thumbnails the app sends: two `img[src^="data:image/png"]` tiles,
  decoded at 288x180, and offers 15/30/60 FPS (picking 15 relabels the tier `720p 15FPS`);
- a friend request sent by a browser user to the desktop user, with the window blurred and
  desktop notifications allowed: the main process saw `setBadgeCount(1)` and `flashFrame(true)`
  on the IPC channels and called `app.setBadgeCount(1)` and `BrowserWindow.flashFrame(true)`.
  The check turns Playwright's focus emulation off (`Emulation.setFocusEmulationEnabled`),
  otherwise `document.hasFocus()` stays true and the client does not alert.

macOS build of the same run on the Mac mini (ad-hoc signature, 1.6.1, quarantine cleared): both
`scripts/desktop/smoke.sh` launches passed (selector page; `--force-server` reached
`https://dablo-test.kildall.ar/login`); no `stoat-desktop` process was left.

The desktop builds are those of run 47655846869; the commits after `28b223929` change only the
live spec and documentation, not `desktop/`, `web/` or `server/`.

Afterwards: the 17 e2e registration invites that still had uses were revoked, and the stack was
left on the tags above with `invite_only` `false` (`smoke.spec.ts` 2/2 on chromium).

## Home DNS entry (added 2026-12-05, owner-approved)

`dablo-test.kildall.ar → 10.0.10.91` exists as a rewrite entry on both AdGuard servers
(`10.0.10.10` and `10.0.10.11`). The rewrites list is not synced between them, so it was
added to each server individually, through the AdGuard API. It must be removed when
this stack is destroyed: AdGuard UI → Filters → DNS rewrites, on both servers
individually.

## Browser scenarios (`e2e/`)

`e2e/run.sh [--project=chromium|firefox] [specs/<name>.spec.ts ...]` syncs `e2e/` to the Pi and runs
Playwright in the `e2e` service (results copied back to `e2e/test-results/`, git-ignored). Every spec
registers its users through `registerFresh` (`e2e/lib/social.ts`), so the suite runs against either
`invite_only` setting, and against any server image: specs that need plan 2's server (`/users/lookup`,
`/admin/invites`, invite-only sign-up) skip with a reason when the stack lacks it.

Registration invite and admin scenarios (`admin-invites`, `signup`) and every spec on an
`invite_only=true` stack need an instance admin account:

```sh
TEST_INVITE_ONLY=true teststack/deploy.sh --tag <plan 2 server tag>   # invite-only stack
eval "$(teststack/e2e/make-admin.sh)"                                  # exports E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD
teststack/e2e/run.sh --project=chromium specs/admin-invites.spec.ts specs/signup.spec.ts
```

`make-admin.sh` refuses to run unless `GET /api/` reports `features.invite_only: true`. It mints a
one-use invite with the server CLI (`docker exec dablotest_api ./revolt-delta admin invite create`),
registers `e2e-admin-<hex>@example.invalid`, and promotes it (`admin user promote <id>`). The password
is printed only in the `export` line on stdout. **Each run leaves one privileged test account in the
stack's database copy**; it is deleted together with the stack (`destroy.sh`, plan 6).

### Brand guard (`e2e/specs/brand.spec.ts`)

The by-hand half of the rebrand spec's "The guard" (`docs/superpowers/specs/2026-12-07-dablo-rebrand-design.md`).
No CI job runs it. Run it **after each upstream refresh and before each rollout of a web image**, with that
image deployed on the test stack:

```sh
teststack/deploy.sh --web-tag sha-<full sha> --server-tag <as running> --livekit-tag <as running>
teststack/e2e/run.sh --project=chromium specs/brand.spec.ts
```

A first test plants leaks on a blank page and checks the detector finds exactly those (negative control).
It fails on any visible "Stoat" or "Revolt" (text, `title`, `aria-label`, `alt`, `placeholder`, shadow roots included) or
any link to a Stoat-run site (a host containing `stoat` or `revolt`, Bluesky, Stoat's GitHub and Ko-fi) on login, sign-up, home (`/friends`), a server channel and every user-settings
page, and on the login and Feedback pages in Finnish (a translation that inflects the name); on a tab title, manifest name or favicon that is not Dablo's (`ICON_SHA256` in `e2e/lib/brand.ts` is the
hash of `web/packages/client/assets/web/icon.ico`: update it when `brand/mark/build-icons.sh` changes the
icon); on corners off the spec's table (a filled button, a message avatar, a rail server icon, the status dot,
the three options of the Light / Dark / System selector chosen and not chosen); on an interface font other
than IBM Plex Sans or icons other than Material Symbols Rounded filled on a fresh profile; on a filled
"off" radio glyph in the server context menu; when the login art (`brand/look/login-art.svg`) is missing from the
login page's left panel, smaller than 300x300 px at 1280x800 or not under the wordmark; when the desktop title bar
(shown in the browser by an init script that defines the `window.native` the client reads) does not show the
mark (`brand/mark/mark.svg`) square, 18px high, centred and in its own purple and white, or shows the lettering; and when a stored
Inter / round-avatar profile is not moved once (or an Inter chosen afterwards does not stick).

It also saves `brand-login.png`, `brand-chat.png`, `brand-settings.png` (dark, 1280x800, the scene of
the spec's `preview-spike.spec.ts.txt`) in `e2e/test-results/`, and for a wider look `brand-menu`,
`brand-login-1000` (the login page at 1000x800), `brand-titlebar` (the top 60px with the title bar), `brand-settings-lower`, `brand-dialog`, `brand-home` and one `brand-settings-page-<n>` per settings page. Compare them by eye
with `approved-chat.png` and `approved-settings.png` in the spec's assets folder; the last accepted ones are in
its `final/` subfolder. There is no pixel-diff gate.
