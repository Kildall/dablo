# Pi test stack

Throwaway copy of the dablo stack for validating the upstream refresh. It runs
on the Pi (`dietpi@10.0.10.4`) as compose project `dablo-test`, against a copy of
the live database, at `https://dablo-test.kildall.ar` (Caddy at 10.0.10.91,
LiveKit at 10.0.10.92; 10.0.10.93 is reserved for the Playwright runner).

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
