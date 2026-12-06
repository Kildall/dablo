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

## Home DNS entry (added 2026-12-05, owner-approved)

`dablo-test.kildall.ar → 10.0.10.91` exists as a rewrite entry on both AdGuard servers
(`10.0.10.10` and `10.0.10.11`). The rewrites list is not synced between them, so it was
added to each server individually, through the AdGuard API. It must be removed when
this stack is destroyed: AdGuard UI → Filters → DNS rewrites, on both servers
individually.
