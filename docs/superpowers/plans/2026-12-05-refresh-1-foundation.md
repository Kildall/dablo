# Refresh 1: Foundation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Get clean upstream Stoat, at the pinned versions, built by dablo's CI and running on a Pi test stack against a copy of the live database, with a verified backup and a scripted two-client voice call passing.

**Architecture:** On branch `upstream-refresh`, the four vendored component directories are replaced by squashed `git subtree` imports of upstream at pinned tags, and every dablo-owned build file moves outside the subtrees so future `git subtree pull`s do not conflict. CI builds images tagged `sha-<sha>` and `refresh`, never `latest`, from that branch. A separate compose project on the Raspberry Pi runs those images against a restored dump of the live database, driven by a Playwright container on the LAN.

**Tech Stack:** git subtree, GitHub Actions, Docker Buildx bake, cargo-chef, Docker Compose, Caddy, MongoDB 8.2, LiveKit 1.9.14, Playwright (Chromium + Firefox), bats, bash.

**Spec:** `docs/superpowers/specs/2026-12-05-upstream-refresh-design.md`. Roadmap: `docs/superpowers/plans/2026-12-05-upstream-refresh-roadmap.md`.

## Global Constraints

- Pins: server `stoatchat/stoatchat` tag `v0.16.5`; web `stoatchat/for-web` tag `stoat-for-web-v0.18.3`; desktop `stoatchat/for-desktop` tag `v1.6.0`; livekit `stoatchat/livekit-server` tag `v1.9.14`; `revoltchat/solid-livekit-components` commit `a67176da7f0580ea9fdad22e58a963668f047fca`.
- Nothing from this work is pushed as `ghcr.io/kildall/dablo-*:latest`. Not from the branch, not by `workflow_dispatch`.
- The live stack (Colima VM, `/opt/compose/dablo`, `/opt/stacks/dablo`) is read-only in this plan. The only writes on the VM are local image tags (Task 7). Read `~/docker/CLAUDE.md` before any command on the VM; drive it with `colima ssh -- docker …` after `export PATH="/opt/homebrew/bin:$PATH"; export LIMA_HOME="$HOME/.colima/_lima"`.
- Read `~/docker/pi/CLAUDE.md` before any command on the Pi (`ssh dietpi@10.0.10.4`). The Pi host cannot reach its own macvlan IPs: check macvlan services from the Mac or from a sibling macvlan container, never from the Pi host shell. Pin both `ipv4_address` and `mac_address` (`02:42:0a:00:0a:<last octet hex>`) on every macvlan service. No host-published ports.
- No secret goes into git. Secrets live only in `/opt/compose/dablo-test/.env` on the Pi (mode `0600`) and in the backup directory on `/Volumes/Tarismo`. Never print secret values into logs or task reports.
- The test stack must not be able to contact real users: no Cloudflare tunnel, no SMTP settings, no `pushd` service, no Sentry DSNs.
- Inside subtree directories (`server/`, `web/`, `desktop/`, `livekit/`) this plan changes nothing except removing submodule gitlinks. All dablo-owned files live outside them.
- dablo release tags (`v1.1.13`, …) and upstream tags share names. Upstream tags are fetched only into `refs/upstream/<name>/*`, never into `refs/tags/`.
- Commits use Conventional Commits. Pushing `upstream-refresh` to `origin` is part of this plan (CI needs it); the repo is public. Never push to `main`.
- LAN addresses reserved for the test stack: web entry `10.0.10.91` (`02:42:0a:00:0a:5b`), LiveKit `10.0.10.92` (`02:42:0a:00:0a:5c`), Playwright runner `10.0.10.93` (`02:42:0a:00:0a:5d`). Confirm each is free (Task 8, Step 1) before use.

## Review Focus

Conditions the spec implies that are most likely to bite, each pinned by a test in the task named:

1. A manual `workflow_dispatch` run on the branch, or a tag push, publishes `:latest` → the tag script must emit `latest` for `refs/heads/main` only. (Task 1)
2. The subtree import leaves submodule gitlinks (web has two, desktop has one) → checkouts and image builds break in ways that look unrelated. (Task 3)
3. The test stack's config is derived carelessly from live and can send real email or push notifications to real users. (Task 8)
4. The backup lands on an unmounted or wrong path (a plain directory under `/Volumes/`) and is silently useless. (Task 7)
5. A health check run from the Pi host against a macvlan IP fails for network-design reasons and is misread as a broken stack, or passes against the wrong thing. (Task 8, Task 10)

---

## File structure

Created by this plan (all outside subtrees):

| Path | Responsibility |
|---|---|
| `scripts/ci/image-tags.sh` | The one place that decides which image tags a CI run publishes |
| `tests/ci/image-tags.bats` | Tests for it |
| `docker/server.Dockerfile` | dablo's cargo-chef server image build (moved from `server/Dockerfile`) |
| `docker/docker-bake.hcl` | Bake targets for the eight server images (moved from `server/docker-bake.hcl`) |
| `scripts/refresh/import-upstream.sh` | Idempotent subtree import at the pinned versions |
| `scripts/refresh/pins.env` | The pinned versions, sourced by scripts and CI |
| `tests/refresh/tree.bats` | Asserts the imported tree matches upstream and has no gitlinks |
| `scripts/refresh/delta-inventory.sh` | Lists every dablo-changed path per component against its snapshot commit |
| `docs/superpowers/specs/2026-12-05-unlisted-changes.md` | The inventory result, for the owner |
| `scripts/ops/backup-live.sh` | Backup of the live database, data and config to Tarismo |
| `scripts/ops/verify-backup.sh` | Restores the dump into a scratch Mongo on the Pi and compares counts |
| `tests/ops/backup-live.bats` | Tests the backup script's guards with stubbed commands |
| `teststack/compose.yaml`, `teststack/Caddyfile`, `teststack/Revolt.toml.tmpl`, `teststack/livekit.yml.tmpl` | The Pi test stack definition |
| `teststack/deploy.sh`, `teststack/load-dump.sh`, `teststack/destroy.sh` | Operate it from the Mac |
| `tests/teststack/config.bats` | Lints the rendered config for anything that could reach real users |
| `teststack/e2e/` | Playwright project: `package.json`, `playwright.config.ts`, `lib/`, `specs/` |
| `.github/workflows/checks.yml` | Runs upstream's own server and web test suites on the branch |

Modified: `.github/workflows/docker-server.yml`, `docker-web.yml`, `docker-livekit.yml`.

---

### Task 1: CI can never publish `latest` from this work

**Files:**
- Create: `scripts/ci/image-tags.sh`, `tests/ci/image-tags.bats`
- Modify: `.github/workflows/docker-server.yml`, `.github/workflows/docker-web.yml`, `.github/workflows/docker-livekit.yml`

**Interfaces:**
- Produces: `scripts/ci/image-tags.sh <git-ref> <sha>` prints one tag per line. Later tasks rely on the tags `sha-<sha>` (immutable) and `refresh` (moving, branch `upstream-refresh` only).

- [ ] **Step 1: Write the failing tests** in `tests/ci/image-tags.bats`

```bash
@test "main publishes latest and sha" {
  run scripts/ci/image-tags.sh refs/heads/main abc123
  [ "$status" -eq 0 ]
  [ "${lines[0]}" = "sha-abc123" ]
  [ "${lines[1]}" = "latest" ]
  [ "${#lines[@]}" -eq 2 ]
}
@test "upstream-refresh publishes refresh and sha, never latest" {
  run scripts/ci/image-tags.sh refs/heads/upstream-refresh abc123
  [ "${lines[0]}" = "sha-abc123" ]
  [ "${lines[1]}" = "refresh" ]
  [[ "$output" != *latest* ]]
}
@test "any other branch publishes sha only" {
  run scripts/ci/image-tags.sh refs/heads/feature/x abc123
  [ "$output" = "sha-abc123" ]
}
@test "a tag ref publishes sha only" {
  run scripts/ci/image-tags.sh refs/tags/v1.6.0 abc123
  [ "$output" = "sha-abc123" ]
}
@test "missing arguments fail" {
  run scripts/ci/image-tags.sh refs/heads/main
  [ "$status" -ne 0 ]
}
```

- [ ] **Step 2: Run** `bats tests/ci/image-tags.bats`. Expected: all fail, script not found.
- [ ] **Step 3: Implement `scripts/ci/image-tags.sh`** (`set -euo pipefail`, executable). `shellcheck` clean.
- [ ] **Step 4: Run** `bats tests/ci/image-tags.bats`. Expected: 5 passing.
- [ ] **Step 5: Wire the three docker workflows.**
  - Add `upstream-refresh` to `on.push.branches` in each, keeping `main`.
  - In each `merge` job: check out the repo (sparse, `scripts/ci`), and replace the hard-coded `-t …:latest -t …:sha-${SHA}` pair with one `-t` per line of `scripts/ci/image-tags.sh "${{ github.ref }}" "${{ github.sha }}"`.
  - `docker-server.yml`: bake files become `docker/docker-bake.hcl` + `ci-tags.json`; add `docker/**` and `scripts/ci/**` to `paths`. (The files themselves move in Task 4; until then this workflow is expected to fail on the branch.)
  - `docker-web.yml`: remove the `NODE_MEMORY` and `VITE_SOURCEMAP` build args (upstream's Dockerfile has neither).
- [ ] **Step 6: Verify no literal `latest` tag remains:** `grep -n ':latest' .github/workflows/docker-*.yml`. Expected: no output.
- [ ] **Step 7: Commit** `ci: derive image tags from ref so only main can publish latest`.

---

### Task 2: List every dablo change the verdict table does not name

Done before the import, while `main`'s tree is still what is checked out.

**Files:**
- Create: `scripts/refresh/pins.env`, `scripts/refresh/delta-inventory.sh`, `docs/superpowers/specs/2026-12-05-unlisted-changes.md`

**Interfaces:**
- Produces: `scripts/refresh/pins.env` defining, for `server`, `web`, `desktop`, `livekit`, `slc`: `<NAME>_URL`, `<NAME>_REF` (the pin from Global Constraints) and, for the first three, `<NAME>_BASE` (`ba798490`, `32dae942`, `a162219`). Git remotes `up-server`, `up-web`, `up-desktop`, `up-livekit`, `up-slc`, with tags fetched to `refs/upstream/<name>/*`.
- Produces: `scripts/refresh/delta-inventory.sh <server|web|desktop>` prints `<status>\t<path>` for every path that differs between the snapshot commit and `main:<dir>`.

- [ ] **Step 1: Write `pins.env`**, add the five remotes, and fetch with `git fetch --no-tags <remote> '+refs/tags/*:refs/upstream/<name>/*' '+refs/heads/*:refs/remotes/<remote>/*'`.
- [ ] **Step 2: Verify the tag namespace is clean:** `git tag -l | grep -c -E '^(stoat-for-web-|v0\.)'`. Expected: `0`. And `git rev-parse refs/upstream/server/v0.16.5 refs/upstream/web/stoat-for-web-v0.18.3 refs/upstream/desktop/v1.6.0 refs/upstream/livekit/v1.9.14` prints four hashes.
- [ ] **Step 3: Implement `delta-inventory.sh`** as `git diff --name-status <BASE> main:<dir>`, excluding lockfiles, `CHANGELOG.md`, compiled i18n catalogs (`**/locales/**`) and `.github/`.
- [ ] **Step 4: Verify against the known sizes:** the web run reports more than 150 paths; `livekit` is not a valid argument (exit non-zero), since it has no snapshot commit.
- [ ] **Step 5: Write `2026-12-05-unlisted-changes.md`.** One section per component. Every path from the script output is assigned either to a verdict-table row (by the row's name in the spec) or to **Unlisted**, with one line saying what the change does. Read the diff for each unlisted path; do not guess from the filename. Mark each unlisted item with a proposed disposition: `carry` (a correctness fix that still applies to upstream's code), `config` (lives in dablo-owned `config/`, carries automatically), or `ask`.
- [ ] **Step 6: Verify completeness:** every path printed by the three script runs appears in the document (`comm -23` of the sorted lists is empty).
- [ ] **Step 7: Commit** `docs: inventory dablo changes not covered by the refresh verdicts`. Hand the `ask` items to the owner in one message; do not block later tasks on the answer.

---

### Task 3: Replace the four components with pinned upstream subtrees

**Files:**
- Create: `scripts/refresh/import-upstream.sh`, `tests/refresh/tree.bats`
- Delete then re-import: `server/`, `web/`, `desktop/`, `livekit/`
- Restore from `main`: `desktop/assets/` (dablo's files)

**Interfaces:**
- Consumes: `scripts/refresh/pins.env` and the `refs/upstream/*` refs from Task 2.
- Produces: `server/`, `web/`, `desktop/`, `livekit/` identical to upstream at the pins, except: no gitlinks, no `web/.gitmodules`, no `desktop/.gitmodules`; `web/packages/solid-livekit-components/` is a subtree of `up-slc` at the pinned commit; `desktop/assets/` holds the files from `main`. Annotated tag `pre-refresh` on `main`'s head (local only; not pushed in this plan).

- [ ] **Step 1: Write the failing tests** in `tests/refresh/tree.bats`

```bash
load_pins() { source scripts/refresh/pins.env; }
@test "no submodule gitlinks anywhere" {
  run bash -c "git ls-files -s | grep -c '^160000'"
  [ "$output" = "0" ]
}
@test "server tree equals upstream v0.16.5" {
  run git diff --quiet refs/upstream/server/v0.16.5 HEAD:server
  [ "$status" -eq 0 ]
}
@test "livekit tree equals upstream v1.9.14" {
  run git diff --quiet refs/upstream/livekit/v1.9.14 HEAD:livekit
  [ "$status" -eq 0 ]
}
@test "web differs from upstream only by submodule plumbing" {
  run bash -c "git diff --name-only refs/upstream/web/stoat-for-web-v0.18.3 HEAD:web | grep -v -E '^(\.gitmodules|packages/client/assets|packages/solid-livekit-components(/|$))'"
  [ -z "$output" ]
}
@test "solid-livekit-components equals the pinned commit" {
  run git diff --quiet a67176da7f0580ea9fdad22e58a963668f047fca HEAD:web/packages/solid-livekit-components
  [ "$status" -eq 0 ]
}
@test "desktop differs from upstream only by assets and .gitmodules" {
  run bash -c "git diff --name-only refs/upstream/desktop/v1.6.0 HEAD:desktop | grep -v -E '^(\.gitmodules|assets(/|$))'"
  [ -z "$output" ]
}
@test "the vendored SDK and lingui fork are gone" {
  [ ! -e web/packages/stoat.js ]
  [ ! -e web/packages/js-lingui-solid ]
}
@test "dablo-owned files survived" {
  [ -f docker-compose.yml ] && [ -d config ] && [ -d android ] && [ -d ios ]
}
```

- [ ] **Step 2: Run** `bats tests/refresh/tree.bats`. Expected: the first seven fail.
- [ ] **Step 3: Implement `import-upstream.sh`.** Order matters:
  1. `git tag -a pre-refresh main -m "dablo before the upstream refresh"` (skip if it exists).
  2. `git rm -r -q server web desktop livekit` and commit `chore: remove vendored components ahead of subtree import`.
  3. For each of server, web, desktop, livekit: `git subtree add --squash --prefix=<dir> <remote> <ref>` where `<ref>` is the full `refs/upstream/<name>/<tag>`.
  4. `git rm --cached` the three gitlinks (`web/packages/client/assets`, `web/packages/solid-livekit-components`, `desktop/assets`), `git rm web/.gitmodules desktop/.gitmodules`, commit `chore: drop upstream submodule links`.
  5. `git subtree add --squash --prefix=web/packages/solid-livekit-components up-slc a67176da7f0580ea9fdad22e58a963668f047fca`.
  6. `git checkout pre-refresh -- desktop/assets` and commit `chore(desktop): restore dablo desktop assets`.
  The script refuses to run on `main` and refuses to run with a dirty tree.

  Web brand assets need no action: upstream's `packages/client/scripts/copyAssets.mjs` falls back to `scripts/assets_fallback` when `packages/client/assets` is absent.
- [ ] **Step 4: Run the script, then** `bats tests/refresh/tree.bats`. Expected: 8 passing.
- [ ] **Step 5: Record the subtree-pull caveat** in `scripts/refresh/README.md`: a future `git subtree pull` on web or desktop reports a modify/delete conflict on the gitlink paths whenever upstream bumps a submodule; resolve by keeping them deleted, and bump `SLC_REF` in `pins.env` by hand.
- [ ] **Step 6: Commit** the script, tests and README: `chore: import upstream at pinned versions as subtrees`.

---

### Task 4: Server images build from upstream source

**Files:**
- Create: `docker/server.Dockerfile` (from `git show pre-refresh:server/Dockerfile`), `docker/docker-bake.hcl` (from `git show pre-refresh:server/docker-bake.hcl`)
- Modify: `.github/workflows/docker-server.yml` (if anything beyond Task 1's edit is needed)

**Interfaces:**
- Produces: images `ghcr.io/kildall/dablo-{api,events,autumn,january,gifbox,crond,pushd,voice-ingress}:sha-<sha>` and `:refresh`, each a manifest list for `linux/amd64` and `linux/arm64`.

- [ ] **Step 1: Confirm the binary set is unchanged.** From `server/crates/**/Cargo.toml`, list the package names of every crate with a `src/main.rs`. Expected: exactly `revolt-delta`, `revolt-bonfire`, `revolt-autumn`, `revolt-january`, `revolt-gifbox`, `revolt-crond`, `revolt-pushd`, `revolt-voice-ingress`. If the set differs, add or remove a bake target and a runtime stage to match, and say so in the task report.
- [ ] **Step 2: Adapt `docker/docker-bake.hcl`:** `_common` gets `context = "./server"` and `dockerfile = "../docker/server.Dockerfile"`.
- [ ] **Step 3: Adapt `docker/server.Dockerfile`** to what v0.16.5 needs, taking upstream's `server/Dockerfile` as the reference for build dependencies:
  - base `rust:1.92.0-slim-trixie` (upstream's), runtime `gcr.io/distroless/cc-debian13:nonroot` and `debian:13`;
  - add `libdav1d-dev` for both the build and target architectures alongside `libssl-dev`;
  - `LABEL org.opencontainers.image.source` stays `https://github.com/Kildall/dablo`;
  - keep cargo-chef, keep `CARGO_BUILD_JOBS` unset-when-empty (the CI passes `2`).
  For `autumn` and `january`: check upstream's `crates/services/autumn/Dockerfile` for the runtime packages it installs. If the binaries link `libdav1d` dynamically, copy the shared library from the `debian:13` stage into those two runtime images.
- [ ] **Step 4: Push the branch** (`git push -u origin upstream-refresh`) and watch: `gh run watch $(gh run list --branch upstream-refresh --workflow "Docker: Server" --limit 1 --json databaseId -q '.[0].databaseId')`. Expected: success on both architectures.
- [ ] **Step 5: Verify tags.** `docker buildx imagetools inspect ghcr.io/kildall/dablo-api:refresh` (run on the Pi) lists `linux/amd64` and `linux/arm64`. `docker buildx imagetools inspect ghcr.io/kildall/dablo-api:latest --format '{{json .Manifest.Digest}}'` equals the digest recorded before the push: `latest` did not move.
- [ ] **Step 6: Verify every binary starts.** The runtime images are distroless, so there is no shell or `ldd`. On the Pi, run each of the eight `:refresh` images with no config and no network (`docker run --rm --network none <image>:refresh`). Expected: each exits with a configuration or connection error. `error while loading shared libraries` or `exec format error` is a failure.
- [ ] **Step 7: Commit** `build(server): move dablo image build out of the subtree and update for v0.16.5`.

---

### Task 5: Web and LiveKit images build from upstream source

**Files:**
- Modify: `.github/workflows/docker-web.yml`, `.github/workflows/docker-livekit.yml` (only if the run shows a need)

**Interfaces:**
- Produces: `ghcr.io/kildall/dablo-web:refresh` (upstream's `web/Dockerfile`; serves on port **5000**; configured at start by env vars `VITE_HOST`, `VITE_API_URL`, `VITE_DEV_WS_URL`, `VITE_DEV_MEDIA_URL`, `VITE_DEV_PROXY_URL`, `VITE_DEV_GIFBOX_URL`, `VITE_GIFBOX_API_KEY`, `VITE_RNNOISE_WORKLET_CDN_URL`) and `ghcr.io/kildall/dablo-livekit:refresh`.

- [ ] **Step 1: Watch both workflow runs** on the push from Task 4. Fix what fails. Known risks: upstream's web Dockerfile copies `patches/` and expects `pnpm@11.3.0` and Node 24; the LiveKit workflow reads `livekit/go.mod` for the Go version.
- [ ] **Step 2: Verify the web image serves and injects.** On the Pi: run `dablo-web:refresh` on a throwaway bridge network with `VITE_API_URL=https://example.invalid/api`; from a sibling `curlimages/curl` container, `GET /` returns 200 with `<div id="root"`, and the container log contains `Injection complete.`. Remove both containers.
- [ ] **Step 3: Verify LiveKit reports its version.** `docker run --rm ghcr.io/kildall/dablo-livekit:refresh --version` contains `1.9.14`.
- [ ] **Step 4: Commit** any workflow fixes: `ci: build web and livekit images from upstream sources`.

---

### Task 6: Upstream's own test suites run on the branch

Gives plans 2 to 5 a green baseline to add tests to. The Mac has no Rust or Node toolchain, so tests run in CI.

**Files:**
- Create: `.github/workflows/checks.yml`

- [ ] **Step 1: Write `checks.yml`**, triggered on push to `upstream-refresh` and on pull requests, with two jobs modelled on upstream's own workflows (read them; do not copy their private runner labels):
  - `server`: mirrors `server/.github/workflows/rust.yaml`: the `TEST_DB=REFERENCE` nextest run and the `TEST_DB=MONGODB` run with a `mongo` service container. `working-directory: server`. Runner `ubuntu-latest`.
  - `web`: mirrors the lint, typecheck and unit-test jobs of `web/.github/workflows/build-and-test.yml`. `working-directory: web`. Not the e2e job.
- [ ] **Step 2: Push and watch.** Expected: both jobs green on unmodified upstream. A failure here is an environment difference to fix in `checks.yml`, not in the subtrees. If an upstream test is genuinely flaky or needs Stoat-internal infrastructure, skip that single test by name in the workflow and list it in the task report.
- [ ] **Step 3: Commit** `ci: run upstream server and web test suites on the refresh branch`.

---

### Task 7: Back up the live instance and prove the backup restores

**Files:**
- Create: `scripts/ops/backup-live.sh`, `scripts/ops/verify-backup.sh`, `tests/ops/backup-live.bats`

**Interfaces:**
- Produces: `scripts/ops/backup-live.sh [--dest DIR]` writes `DIR/<UTC timestamp>/` containing `mongo.archive.gz` (`mongodump --archive --gzip` of database `revolt`), `stacks-dablo.tar.gz` (`/opt/stacks/dablo` without `data/db`), `compose-dablo.tar.gz` (`/opt/compose/dablo`, includes `.env`), `image-digests.txt` (`<container>\t<image>\t<digest>` per running `revolt_*` container), `counts.json` (`{"migration_revision": <n>, "collections": {<name>: <count>}}` at dump time), and prints the directory path on the last line of stdout. Default `DIR` is `/Volumes/Tarismo/backups/dablo-refresh`.
- Produces: `scripts/ops/verify-backup.sh <backup-dir>` exits 0 only if the dump restores into a scratch Mongo on the Pi and every collection's count is ≥ the count in `counts.json`.

- [ ] **Step 1: Write the failing tests** in `tests/ops/backup-live.bats`, with `colima`, `mount` and `df` stubbed on `PATH`

```bash
@test "refuses when the destination volume is not a mount point" {
  STUB_MOUNTED=no run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/Volumes/Tarismo/x"
  [ "$status" -ne 0 ]
  [[ "$output" == *"not mounted"* ]]
}
@test "refuses when free space is under 5 GiB" {
  STUB_FREE_KB=1000000 run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
  [[ "$output" == *"free space"* ]]
}
@test "fails and leaves no timestamp dir when mongodump fails" {
  STUB_DUMP_FAIL=1 run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
  [ -z "$(ls -A "$BATS_TMPDIR/ok" 2>/dev/null)" ]
}
@test "fails when the dump is empty" {
  STUB_DUMP_EMPTY=1 run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
}
@test "never prints secret values" {
  run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [[ "$output" != *"STUBSECRET"* ]]
}
```

- [ ] **Step 2: Run** `bats tests/ops/backup-live.bats`. Expected: fail, script not found.
- [ ] **Step 3: Implement `backup-live.sh`.** The mount guard applies when the destination is under `/Volumes/`: the volume directory must be a mount point. Write into `<timestamp>.partial` and rename on success. Files are created with `umask 077`. The live stack is not stopped; this is a hot backup, good enough for the test stack (the cutover plan takes a cold one).
- [ ] **Step 4: Run** `bats tests/ops/backup-live.bats`. Expected: 5 passing.
- [ ] **Step 5: Implement `verify-backup.sh`.** On the Pi: start `mongo:8.2` (the live server is 8.2.9) as `dablo-backup-verify` on a throwaway bridge network with no volume, stream the archive in over `ssh … docker exec -i … mongorestore --archive --gzip`, compare counts, and always remove the container and network on exit.
- [ ] **Step 6: Take a real backup and verify it.** `scripts/ops/backup-live.sh` then `scripts/ops/verify-backup.sh <dir>`. Expected: exit 0, and the log line for `registration_invites` and `accounts` shows non-zero counts. `jq .migration_revision <dir>/counts.json` prints `50`.
- [ ] **Step 7: Pin the running images on the VM.** For each line of `image-digests.txt`: `colima ssh -- docker tag <image>@<digest> <image-repo>:pre-refresh`. Verify: `colima ssh -- docker images --format '{{.Repository}}:{{.Tag}}' | grep -c ':pre-refresh$'` equals the number of distinct `ghcr.io/kildall/dablo-*` images in the file. These are local tags on the VM; nothing is pushed.
- [ ] **Step 8: Commit** `feat(ops): live backup and restore verification scripts`.

---

### Task 8: Test stack definition and config that cannot reach real users

**Files:**
- Create: `teststack/compose.yaml`, `teststack/Caddyfile`, `teststack/Revolt.toml.tmpl`, `teststack/livekit.yml.tmpl`, `teststack/deploy.sh`, `teststack/destroy.sh`, `teststack/README.md`, `tests/teststack/config.bats`

**Interfaces:**
- Consumes: images tagged `refresh` (Tasks 4, 5).
- Produces: on the Pi, compose project `dablo-test` at `/opt/compose/dablo-test/` with data in `/opt/stacks/dablo-test/`; every container named `dablotest_<service>`. Public base URL `https://dablo-test.kildall.ar` with the same path layout as live (`/api`, `/ws`, `/autumn`, `/january`, `/livekit`). Mongo service name `database`, database name `revolt`.
- Produces: `teststack/deploy.sh [--tag TAG]` (default `refresh`) renders the templates, copies the stack to the Pi, pulls and starts it. `teststack/deploy.sh --render-only DIR` renders into a local directory without touching the Pi (used by tests). `teststack/destroy.sh` removes containers, networks and `/opt/stacks/dablo-test`.
- Produces: `/opt/compose/dablo-test/.env` on the Pi with `TEST_LIVEKIT_KEY`, `TEST_LIVEKIT_SECRET`, `TEST_FILES_ENCRYPTION_KEY`, `TEST_MINIO_PASSWORD`, `TEST_RABBIT_PASSWORD`, `CLOUDFLARE_API_TOKEN`.

Decisions:
- Services: `database` (`mongo:8.2`), `redis`, `rabbit`, `minio`, `createbuckets`, `api`, `events`, `autumn`, `january`, `crond`, `voice-ingress`, `livekit`, `web`, `caddy`. **Not** `pushd`, **not** `tunnel`, **not** `gifbox`.
- Networks: a private bridge `dablotest_net` for everything; `caddy` also on `lan-macvlan` at `10.0.10.91`; `livekit` also on `lan-macvlan` at `10.0.10.92`.
- TLS: Caddy (the same `xcaddy` build with `caddy-dns/cloudflare` the live stack uses) gets a real certificate for `dablo-test.kildall.ar` by DNS challenge. This reuses the live stack's `CLOUDFLARE_API_TOKEN`, copied from the VM's `/opt/compose/dablo/.env` to the Pi's `.env` without passing through git or logs. If the owner would rather not reuse the token, switch the site block to `tls internal`; the Playwright project already sets `ignoreHTTPSErrors`.
- `Revolt.toml.tmpl` starts from upstream's defaults (`server/crates/core/config/Revolt.toml`) and sets only: `[database]`, `[hosts]` (all under `https://dablo-test.kildall.ar`), `[hosts.livekit] worldwide = "wss://dablo-test.kildall.ar/livekit"`, `[rabbit]`, `[api.registration] invite_only = false`, `[api.livekit.nodes.worldwide]`, `[files] encryption_key` and `[files.s3]`, and the `[features.limits]` values from `config/Revolt.toml`. Captcha, SMTP, pushd credentials and Sentry are left at upstream's empty defaults. `files.encryption_key` is the live value (existing file records were encrypted with it); every other secret is freshly generated by `deploy.sh` on first run.
- `livekit.yml.tmpl`: `port: 7880`, Redis, the webhook to `http://voice-ingress:8500/worldwide`, `rtc.node_ip: 10.0.10.92`, `rtc.use_external_ip: false`, UDP port range `50000-50100`, no TURN, no STUN servers. It is a new file for the test stack and copies nothing from the live `livekit.yml`.
- `web` env: `VITE_HOST`, `VITE_API_URL`, `VITE_DEV_WS_URL`, `VITE_DEV_MEDIA_URL`, `VITE_DEV_PROXY_URL` set from the base URL; the GIF and RNNoise variables unset. Caddy proxies the catch-all to `web:5000`.

- [ ] **Step 1: Confirm the three LAN addresses are free.** From the Mac: `for ip in 91 92 93; do ping -c1 -t1 10.0.10.$ip >/dev/null && echo "10.0.10.$ip IN USE"; done; arp -an | grep -E '10\.0\.10\.9[123]\)'`. Expected: no "IN USE" line and no complete ARP entry. If one is taken, stop and report.
- [ ] **Step 2: Write the failing tests** in `tests/teststack/config.bats` (each renders with `teststack/deploy.sh --render-only "$BATS_TMPDIR/r"` and dummy secrets in the environment)

```bash
@test "no service that can reach real users" {
  run yq '.services | keys | .[]' "$R/compose.yaml"
  [[ "$output" != *pushd* ]] && [[ "$output" != *tunnel* ]] && [[ "$output" != *cloudflared* ]]
}
@test "rendered Revolt.toml has no SMTP host, push credentials or Sentry DSN" {
  run python3 -c 'import sys,tomllib; c=tomllib.load(open(sys.argv[1],"rb"))
assert not c.get("api",{}).get("smtp",{}).get("host")
assert not c.get("pushd",{}).get("vapid",{}).get("private_key")
assert not c.get("pushd",{}).get("fcm",{}).get("private_key")
assert not c.get("pushd",{}).get("apn",{}).get("pkcs8")
assert not any(c.get("sentry",{}).values())' "$R/Revolt.toml"
  [ "$status" -eq 0 ]
}
@test "no hostname of the live instance appears anywhere" {
  run grep -rn -E 'dablo\.kildall\.ar|turn\.kildall\.ar' "$R"
  [ "$status" -ne 0 ]
}
@test "every container name is prefixed and none collides with live" {
  run bash -c "yq '.services[].container_name' '$R/compose.yaml' | grep -v '^dablotest_'"
  [ -z "$output" ]
}
@test "no host-published ports" {
  run yq '[.services[] | select(has("ports"))] | length' "$R/compose.yaml"
  [ "$output" = "0" ]
}
@test "every macvlan service pins ip and mac" {
  run yq '[.services[] | select(.networks | has("lan-macvlan")) | .networks."lan-macvlan" | select((has("ipv4_address") and has("mac_address")) | not)] | length' "$R/compose.yaml"
  [ "$output" = "0" ]
}
@test "images use the requested tag, never latest" {
  run grep -c 'ghcr.io/kildall/dablo-.*:latest' "$R/compose.yaml"
  [ "$output" = "0" ]
}
@test "rendered files contain no unexpanded placeholders" {
  run grep -rn '\${' "$R/Revolt.toml" "$R/livekit.yml"
  [ "$status" -ne 0 ]
}
```

- [ ] **Step 3: Run** `bats tests/teststack/config.bats`. Expected: fail.
- [ ] **Step 4: Write the compose file, Caddyfile, templates and `deploy.sh --render-only`.** Templates are rendered with `envsubst` restricted to the named variables.
- [ ] **Step 5: Run** `bats tests/teststack/config.bats`. Expected: 8 passing.
- [ ] **Step 6: Implement the deploying half of `deploy.sh` and `destroy.sh`.** `deploy.sh` creates the Pi `.env` on first run (generating secrets with `openssl rand`, reading `files.encryption_key` and `CLOUDFLARE_API_TOKEN` from the VM over `colima ssh` into variables, never echoing them), `chmod 600`, rsyncs the rendered stack over ssh (scp is broken on the Pi; use rsync or an ssh pipe), then `docker compose pull && docker compose up -d`. `destroy.sh` asks for the literal word `destroy` on stdin before removing data.
- [ ] **Step 7: Commit** `feat(teststack): Pi test stack definition with config guards`. (Deployment happens in Task 9.)

---

### Task 9: Run upstream's migrations on the copy and bring the stack up

**Files:**
- Create: `teststack/load-dump.sh`
- Modify: `teststack/README.md` (results)

**Interfaces:**
- Consumes: a backup directory from Task 7; the stack from Task 8.
- Produces: `teststack/load-dump.sh <backup-dir>` stops `api events crond voice-ingress autumn january`, drops and restores database `revolt` in `dablotest_database` from the dump, and starts them again. After it, the copy is at upstream's latest migration revision (`55`).

- [ ] **Step 1: Deploy with an empty database:** `teststack/deploy.sh`. Expected: `ssh dietpi@10.0.10.4 'docker ps --filter name=dablotest_ --format "{{.Names}} {{.Status}}"'` shows all 13 long-running services up and `dablotest_createbuckets` exited 0.
- [ ] **Step 2: Check memory headroom on the Pi:** `ssh dietpi@10.0.10.4 free -m`. Expected: `available` above 2500 MB. If below, stop and report before adding browsers in Task 10.
- [ ] **Step 3: Implement and run `load-dump.sh <backup-dir>`.**
- [ ] **Step 4: Verify the migration.** `ssh dietpi@10.0.10.4 'docker logs dablotest_api 2>&1 | grep -i migration'` ends with `Migration complete. Currently at revision 55.` and contains no error. `docker exec dablotest_database mongosh --quiet revolt --eval 'db.migrations.findOne().revision'` prints `55`.
- [ ] **Step 5: Verify the data survived.** In the copy, compare against `counts.json`: `accounts`, `users`, `messages`, `servers`, `channels`, `server_members`, `registration_invites` are each ≥ the dumped count. Collection `account_invites` exists and `invites` does not (migration 50 renames it). Record the before/after counts table in `teststack/README.md`.
- [ ] **Step 6: Verify the entry point from the Mac** (not from the Pi host): `curl -sS --resolve dablo-test.kildall.ar:443:10.0.10.91 https://dablo-test.kildall.ar/api/ | jq -r '.revolt, .features.invite_only, .ws'`. Expected: `0.16.5`, `false`, `wss://dablo-test.kildall.ar/ws`. And `curl -sS -o /dev/null -w '%{http_code}' --resolve dablo-test.kildall.ar:443:10.0.10.91 https://dablo-test.kildall.ar/` prints `200`.
- [ ] **Step 7: Verify nothing left the building.** `ssh dietpi@10.0.10.4 'docker logs dablotest_api 2>&1 | grep -i -c -E "smtp|email sent"'` prints `0`.
- [ ] **Step 8: Commit** `feat(teststack): load a live dump and record the migration result`.

---

### Task 10: Scripted browsers prove login and a two-client call on clean upstream

**Files:**
- Create: `teststack/e2e/package.json`, `teststack/e2e/playwright.config.ts`, `teststack/e2e/lib/session.ts`, `teststack/e2e/lib/rtc.ts`, `teststack/e2e/specs/smoke.spec.ts`, `teststack/e2e/specs/call.spec.ts`, `teststack/e2e/run.sh`
- Modify: `teststack/compose.yaml` (add the runner under a `e2e` profile)

**Interfaces:**
- Produces: service `e2e` in the test compose (profile `e2e`, image `mcr.microsoft.com/playwright` at the version matching `package.json`, on `lan-macvlan` only at `10.0.10.93` with pinned MAC, `extra_hosts: ["dablo-test.kildall.ar:10.0.10.91"]`, the `e2e/` directory mounted at `/work`). It is on the LAN like a real client, so it reaches Caddy at `.91` and LiveKit media at `.92`.
- Produces: `teststack/e2e/run.sh [playwright args]` syncs `e2e/` to the Pi, runs `docker compose --profile e2e run --rm e2e npx playwright test "$@"`, and copies `test-results/` back to `teststack/e2e/test-results/` on the Mac.
- Produces (for plans 2 to 5):
  - `lib/session.ts`: `registerUser(page: Page, name: string): Promise<{ email: string; password: string; username: string }>` (unique per run, completes sign-up and onboarding through the UI); `login(page: Page, creds): Promise<void>`; `createServerWithVoiceChannel(page: Page, name: string): Promise<{ serverId: string; voiceChannelId: string; inviteCode: string }>`; `joinServer(page: Page, inviteCode: string): Promise<void>`; `joinVoice(page: Page, serverId: string, channelId: string): Promise<void>`.
  - `lib/rtc.ts`: `inboundPackets(page: Page, kind: "audio" | "video"): Promise<number>` returning the sum of `packetsReceived` over the page's `RTCPeerConnection` inbound-rtp reports of that kind (peer connections are captured by an init script that wraps `window.RTCPeerConnection`); `expectMediaFlowing(page: Page, kind, withinMs = 15000): Promise<void>` which passes when `inboundPackets` rises by at least 50 between two samples.
- Playwright projects: `chromium` with launch args `--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`, `--auto-select-desktop-capture-source=Entire screen`; `firefox` with prefs `media.navigator.streams.fake=true`, `media.navigator.permission.disabled=true`. `baseURL: https://dablo-test.kildall.ar`, `ignoreHTTPSErrors: true`, `screenshot: "on"`, `trace: "retain-on-failure"`, `workers: 1`.

- [ ] **Step 1: Write the failing specs.**

`specs/smoke.spec.ts`:

```ts
test("the app loads and reports the upstream version", async ({ page, request }) => {
  const root = await (await request.get("/api/")).json();
  expect(root.revolt).toBe("0.16.5");
  await page.goto("/");
  await expect(page.locator("#root")).not.toBeEmpty();
});

test("a new user can register, log out and log back in", async ({ page }) => {
  const creds = await registerUser(page, "smoke");
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await login(page, creds);
  await expect(page.getByText(creds.username).first()).toBeVisible();
});
```

`specs/call.spec.ts`:

```ts
test("two clients in a voice channel receive each other's audio", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const ca = await registerUser(a, "caller-a");
  const cb = await registerUser(b, "caller-b");
  const s = await createServerWithVoiceChannel(a, "call-smoke");
  await joinServer(b, s.inviteCode);
  await joinVoice(a, s.serverId, s.voiceChannelId);
  await joinVoice(b, s.serverId, s.voiceChannelId);
  await expectMediaFlowing(a, "audio");
  await expectMediaFlowing(b, "audio");
});

test("a screen share from one client arrives as video at the other", async ({ browser, browserName }) => {
  test.skip(browserName !== "chromium", "fake screen capture is Chromium-only");
  // same setup as above via a shared fixture, then A starts a screen share
  // through the call UI and B must see inbound video
  await expectMediaFlowing(b, "video");
});
```

Put the two-client setup in a fixture in `lib/session.ts` (`twoInCall`) so both tests and later plans share it.

- [ ] **Step 2: Run** `teststack/e2e/run.sh --project=chromium`. Expected: fails, helpers not implemented.
- [ ] **Step 3: Implement `lib/session.ts` and `lib/rtc.ts`.** Drive the real UI. Find selectors by reading upstream's components under `web/packages/client` (auth flow in `components/auth`, voice in `components/rtc` and `components/ui/components/features/voice`); prefer roles and visible text, and do not add test IDs inside the `web/` subtree. Where upstream's own `web/packages/client/e2e` has a helper for a flow, follow its approach.
- [ ] **Step 4: Run** `teststack/e2e/run.sh --project=chromium`. Expected: 4 passing. If the call test fails on media while the UI shows connected, read `chrome://webrtc-internals`-equivalent stats from the trace and check LiveKit's advertised candidate is `10.0.10.92` (`docker logs dablotest_livekit | grep -i -E 'node ip|candidate'`) before changing the test.
- [ ] **Step 5: Run the Firefox project:** `teststack/e2e/run.sh --project=firefox specs/smoke.spec.ts specs/call.spec.ts`. Expected: smoke and the audio call pass; the screen share test is skipped.
- [ ] **Step 6: Look at the screenshots.** Open the copied `test-results/` images for the call test from both clients and confirm they show two participants in the call, not an error state the assertions missed.
- [ ] **Step 7: Prove the media check can fail.** Stop LiveKit (`docker stop dablotest_livekit`), run the call spec, expected: `expectMediaFlowing` fails within its timeout. Start LiveKit again and re-run, expected: passes.
- [ ] **Step 8: Commit** `test(teststack): Playwright harness with login and two-client call smoke tests`.

---

### Task 11 (needs the owner's go-ahead): a LAN name for the owner's own browser

Everything above works without any DNS change, because the scripted clients and the `curl` checks pin the address themselves. This task changes home DNS, so it runs only when the owner says so.

**Files:**
- Modify: `teststack/README.md`

- [ ] **Step 1: Ask the owner** whether to add `dablo-test.kildall.ar → 10.0.10.91` to AdGuard. Without it `*.kildall.ar` resolves to NPM and the name will not reach the test stack.
- [ ] **Step 2: If yes,** add the rewrite through the AdGuard Home API on the primary (`10.0.10.10`), following `~/docker/CLAUDE.md` §6.5 on where effective rewrites live; the sync job carries it to the Pi's AdGuard. Do not stop or restart AdGuard.
- [ ] **Step 3: Verify from the Mac:** `dig +short dablo-test.kildall.ar @10.0.10.10` and `@10.0.10.11` both print `10.0.10.91`, and `dig +short google.com @10.0.10.10` still answers.
- [ ] **Step 4: Record** in `teststack/README.md` that the rewrite exists and must be removed when the test stack is destroyed (plan 6).

---

## Done when

- `bats -r tests` passes locally (image tags, tree, backup guards, test stack config).
- The three docker workflows and `checks.yml` are green on `upstream-refresh`, and `:latest` digests are unchanged from before the work.
- A verified backup exists on Tarismo and the live images carry local `pre-refresh` tags.
- The Pi test stack runs upstream v0.16.5 / web 0.18.3 / LiveKit (stoat tag v1.9.14, reports 1.13.4) on a copy of live data at migration revision 55.
- `teststack/e2e/run.sh` passes on Chromium and Firefox.
- `docs/superpowers/specs/2026-12-05-unlisted-changes.md` exists and its `ask` items have been sent to the owner.
