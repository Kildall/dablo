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
- `./deploy.sh --render-only DIR` renders locally from `TEST_*` environment variables
  (used by `tests/teststack/config.bats`).
- `./destroy.sh` removes containers, network, `/opt/stacks/dablo-test` and
  `/opt/compose/dablo-test` after you type `destroy`.

Data in `/opt/stacks/dablo-test/{mongo,minio}` is where a copy of the live database and
uploads goes. Switch the Caddy site block to `tls internal` if reusing the Cloudflare
token is unwanted. The Pi must be logged in to ghcr.io to pull the images.
