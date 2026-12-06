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
each way, `POST /net/restore` removes the rules, `GET /net` reports `up`, `cut` or `loss`.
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

## Home DNS entry (added 2026-12-05, owner-approved)

`dablo-test.kildall.ar → 10.0.10.91` exists as a rewrite entry on both AdGuard servers
(`10.0.10.10` and `10.0.10.11`). The rewrites list is not synced between them, so it was
added to each server individually, through the AdGuard API. It must be removed when
this stack is destroyed: AdGuard UI → Filters → DNS rewrites, on both servers
individually.
