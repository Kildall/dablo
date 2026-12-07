# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repository.

## What this is

Dablo is a private, invite-only chat instance built from the open-source Stoat platform (formerly Revolt). This repo is a monorepo: four upstream trees, plus dablo's own features re-added on top as small named commits ("keepers"), plus dablo-only glue (CI, deployment, tests).

| Path | What | Source |
|---|---|---|
| `server/` | Rust backend (Axum, MongoDB, Redis, RabbitMQ, S3) | `stoatchat/stoatchat` |
| `web/` | SolidJS client (Vite, PandaCSS, Lingui) | `stoatchat/for-web` |
| `web/packages/solid-livekit-components/` | SolidJS LiveKit bindings | `revoltchat/solid-livekit-components` |
| `desktop/` | Electron app | `stoatchat/for-desktop` |
| `livekit/` | LiveKit server (Go), unmodified | `stoatchat/livekit-server` |
| `android/`, `ios/` | Imported once, never changed, not built | n/a |
| `docker/` | dablo's server image build (`server.Dockerfile`, `docker-bake.hcl`) and web image build (`web.Dockerfile`, repo-root context) (`docker/README.md`) | dablo |
| `brand/` | Build-time brand layer: edits a copy of `web/` inside `docker/web.Dockerfile` (`brand/README.md`) | dablo |
| `docker-compose.yml`, `config/`, `.env.example` | Self-host of this tree, modelled on `teststack/` | dablo |
| `teststack/` | The Pi test stack: the tested reference deployment, with its e2e suites | dablo |
| `scripts/` | `refresh/` (upstream pins and keeper lists), `ci/`, `desktop/`, `dev/`, `ops/` | dablo |
| `tests/` | bats suites for the scripts, configs and tree rules | dablo |
| `.github/workflows/` | CI | dablo |
| `docs/superpowers/` | Design (`specs/`) and plans (`plans/`) of the upstream refresh | dablo |

The pinned upstream versions are in `scripts/refresh/pins.env`. How to move to a newer upstream version: `scripts/refresh/README.md`.

## Rules for the upstream trees

- `server/`, `web/`, `desktop/` and `livekit/` equal upstream except for dablo's keepers. Change them only as a small named commit, and record every path it creates, edits or deletes in the same commit:
  - `web/`: `scripts/refresh/web-keepers.txt`
  - `web/packages/solid-livekit-components/`: `scripts/refresh/slc-keepers.txt`
  - `desktop/`: `scripts/refresh/desktop-keepers.txt`
  - `server/`: the `allowed` list in `tests/refresh/tree.bats`
  - `livekit/`: no changes at all.
- `tests/refresh/tree.bats` enforces this: it fails when a tree differs from its pin outside the lists, and when a listed path does not really differ.
- Never bump upstream version files (`web/package.json`, `desktop/package.json`, `server/version.txt`, `Cargo.toml` versions, `livekit/version/version.go`) or the release-please manifests inside the trees. They follow the pin.
- Never edit the generated i18n catalogs (`web/packages/client/components/i18n/catalogs`).
- Prefer a small addition next to upstream's code over a rewrite of a file upstream changes often.
- `web/packages/client/assets/` holds dablo's brand assets. Keep it when a subtree merge reports a conflict there.

### What dablo adds

- **Server:** registration invites inside upstream's sign-up handler (`crates/core/database/src/models/registration_invites/`, `crates/delta/src/routes/account/create_account/`), `/admin/invites` (`crates/delta/src/routes/admin/`), `GET /users/lookup` (`crates/delta/src/routes/users/lookup_user.rs`), the admin CLI (`crates/delta/src/cli.rs`), absolute autumn redirects (`crates/services/autumn/src/redirect.rs`).
- **Web:** voice reconnect, screen share quality and picker, split view, fit-all grid, self-hosted RNNoise worklet (`packages/client/public/rnnoise/`), friends features, Invite to Server, the Instance Admin settings page. dablo's additions to the API client are in `packages/client/src/lib/dablo/`.
- **Brand:** the name Dablo, the look and the icons are applied to a copy of `web/` at image build time by `brand/` (`brand/README.md`); `web/` is never edited for them. Four server email templates lose the Stoat disclaimer (listed in `tests/refresh/tree.bats`). The desktop app is `Dablo`: application id `ar.kildall.Dablo`, executable `dablo`, link scheme `dablo://`.
- **Desktop:** server selector (`src/selector/`, `src/native/serverManager.ts`, `src/native/serverStore.ts`), screen picker, permission policy, badge and window flash, dablo's update source.

## Build and test

The development Mac has no Rust or Node toolchain. CI is the test gate.

### CI (`.github/workflows/`)

Workflows run on pushes to `upstream-refresh` and `refresh/**` (and `main`), filtered by path. Work on a `refresh/<name>` branch and push it.

| Workflow | File | Does |
|---|---|---|
| `Upstream test suites` | `checks.yml` | `server/`: `mise build`, `mise test` with `TEST_DB=REFERENCE` and `TEST_DB=MONGODB`. `web/`: `mise build:check`, `mise lint`, `mise format`, `mise test:unit` |
| `Docker: Server` | `docker-server.yml` | Builds the server images from `docker/docker-bake.hcl` |
| `Docker: Web` | `docker-web.yml` | Builds `docker/web.Dockerfile` (repo-root context), which runs the brand layer |
| `Docker: LiveKit` | `docker-livekit.yml` | Builds `livekit/`; only on `upstream-refresh` and `main` |
| `Desktop: branch build` | `desktop-branch.yml` | Unit tests, packaged e2e, installers as artifacts. No release |
| `Desktop` | `desktop.yml` | The same build, then a draft GitHub release on `main` |
| `Repo tests` | `repo-tests.yml` | `bats tests/ci tests/teststack tests/brand tests/dev`; the brand layer's Node tests (`node --test brand/test/*.test.mjs` with `BRAND_WEB_ROOT=web`) |

- **Never run the `Desktop` workflow to get artifacts.** On `main` it creates a draft release. Use `Desktop: branch build`.

### Local

```bash
export PATH="/opt/homebrew/bin:$PATH"
bats -r tests            # from the repo root; plain `bats tests/` runs nothing
```

`tests/refresh` needs the upstream refs fetched into the clone (see `scripts/refresh/README.md`), and `tests/ops` needs macOS, so CI runs only `tests/ci`, `tests/teststack`, `tests/brand` and `tests/dev`.

Brand layer tasks (Node, so on the Pi): `scripts/dev/pi-brand.sh <test|check|extract|typecheck|lint|unit>`. Run `check` after every upstream import; see `brand/README.md`. Icons: `brand/mark/build-icons.sh` (web and desktop).

Web tasks without a local toolchain: `scripts/dev/pi-web.sh <install|unit|typecheck|lint|fmt|lock>` syncs `web/` to the Pi and runs the task in a throwaway Node container.

With a toolchain, the trees use `mise` (`server/.mise/`, `web/.mise/`): in `server/`, `mise build`, `mise test`, `mise check`, `mise start`; in `web/`, `mise install:frozen`, `mise build:deps`, `mise dev`, `mise build:check`, `mise lint`, `mise format`, `mise test:unit`. In `desktop/`: `pnpm install --frozen-lockfile`, `pnpm start`, `pnpm package`, `pnpm make`.

### Pi test stack (`teststack/`)

A full copy of the stack on the Pi at `https://dablo-test.kildall.ar`, running CI-built images against a copy of the live database. Read `teststack/README.md` before using it. It is the reference for how the pieces fit together.

- Deploy: `teststack/deploy.sh [--tag TAG] [--server-tag T] [--web-tag T] [--livekit-tag T]`. `TEST_INVITE_ONLY=true` turns on registration invites.
- Browser scenarios: `teststack/e2e/run.sh [--project=chromium|firefox] [specs/<name>.spec.ts ...]` (Playwright, specs in `teststack/e2e/specs/`).
- Desktop scenarios: `teststack/desktop-e2e/specs/` run in CI against the packaged app; `scripts/desktop/pi-e2e.sh <unpacked e2e-linux-arm64 build>` runs `teststack/desktop-e2e/live/` against the test stack. `scripts/desktop/smoke.sh <executable> <url-regex>` checks that a packaged build starts.
- The stack is shared. Take the lock before a deploy or an e2e run and release it right after, also on failure:
  - take: `ssh dietpi@10.0.10.4 'mkdir /opt/stacks/dablo-test/.lock-held && echo <who> > /opt/stacks/dablo-test/.lock-held/owner'` (`mkdir` fails when it is held: read `owner`, wait, retry)
  - release: `ssh dietpi@10.0.10.4 'rm -rf /opt/stacks/dablo-test/.lock-held'`
- Never assume the stack is in the state you left it: deploy the tags you need after taking the lock.

## Images and releases

- Images are `ghcr.io/kildall/dablo-{api,events,autumn,january,gifbox,crond,pushd,voice-ingress,web,livekit}`.
- `scripts/ci/image-tags.sh` decides the tags: every build gets `sha-<full commit sha>`; `upstream-refresh` also moves `refresh`; `main` also moves `latest`.
- Deployments pin `sha-<full commit sha>`. No compose file in this repo uses `:latest`.
- **Never merge to `main` without first deciding what `:latest` should mean.** A merge moves `:latest` on every image and builds a draft desktop release.
- Never push or tag `:latest` by hand.

### Desktop version

The desktop version is derived, not stored: `scripts/desktop/version.sh` prints `MAJOR.MINOR.(PATCH*100+BUILD)` from upstream's `desktop/package.json` version and `DABLO_DESKTOP_BUILD` in `scripts/desktop/release.env`. Bump `DABLO_DESKTOP_BUILD` for each release; leave `desktop/package.json` alone. The `Desktop` workflow refuses to reuse a version whose tag or release exists, and always creates a draft: a person publishes it after the Windows update test (procedure in `docs/superpowers/plans/2026-12-05-upstream-refresh-roadmap.md`).

## Deployment shape

`teststack/compose.yaml` runs today. The root `docker-compose.yml` and `config/` describe the same stack for a generic host and have not been run. The live deployment mirrors the test stack and is not in this repo.

- **Web container** is upstream's: it serves on port 5000 and is configured only by `VITE_*` environment variables, injected at container start (`web/docker/inject.js`). It does not read `Revolt.toml`. `VITE_RNNOISE_WORKLET_CDN_URL` must end with a slash (`https://<host>/rnnoise/`).
- **MongoDB** is a single-node replica set (`--replSet rs0`): the server uses transactions. It is pinned to 8.2.9.
- **Caddy** strips the `/api`, `/ws`, `/autumn`, `/january` and `/livekit` prefixes and sends everything else to `web:5000`. The server sends absolute autumn redirects, so Caddy needs no extra routes for them.
- **Registration** is `invite_only = true`.

### Admin CLI

`revolt-delta` is also the admin CLI. In a deployment it runs inside the API container:

```bash
docker exec <api container> ./revolt-delta admin invite create [--code C] [--max-uses N] [--expires ISO8601]
docker exec <api container> ./revolt-delta admin invite list
docker exec <api container> ./revolt-delta admin invite revoke <code>
docker exec <api container> ./revolt-delta admin user promote <user_id>
docker exec <api container> ./revolt-delta admin user demote <user_id>
docker exec <api container> ./revolt-delta admin user list-admins
```

A promoted user sees Settings → Instance Admin in the web client.

### Server configuration loading

From `server/crates/core/config/src/settings.rs`, each layer overriding the previous:

1. Compiled-in defaults: `server/crates/core/config/Revolt.toml`.
2. For the working directory and each parent: `Revolt.toml`, then `Revolt.overrides.toml`; and `/Revolt.toml` (where the containers mount it).
3. When `TEST_DB` is set: the compiled-in `Revolt.test.toml`, then any `Revolt.test-overrides.toml` found upward from the working directory.
4. Environment variables with the prefix `REVOLT` and the separator `__`.

Files: `server/Revolt.toml` (local development), `config/Revolt.toml` (root compose), `teststack/Revolt.toml.tmpl` (test stack, a full file). `docs/revolt-toml-reference.md` describes the keys; the compiled-in defaults file is authoritative.

### Operations scripts

- `scripts/ops/backup-live.sh [--dest DIR]`: hot backup of the live instance (reads only). `scripts/ops/verify-backup.sh <backup-dir>`: restores it into a scratch MongoDB on the Pi and compares counts.
- `teststack/load-dump.sh <backup-dir>`: loads a backup into the test stack.
- The live stack is changed only on the owner's instruction.

## Architecture notes

### Server

Cargo workspace (`server/Cargo.toml`):

- `crates/delta`: REST API and admin CLI
- `crates/bonfire`: WebSocket events
- `crates/services/`: `autumn` (files), `january` (link and media proxy), `gifbox`
- `crates/daemons/`: `crond`, `pushd`, `voice-ingress`
- `crates/core/`: shared libraries (`database`, `models`, `permissions`, `config`, `files`, `presence`, `ratelimits`, `result`, ...)

Container ports: delta 14702, bonfire 14703, autumn 14704, january 14705, LiveKit 7880, voice-ingress 8500 (LiveKit webhook).

### Web

pnpm workspace (`web/pnpm-workspace.yaml`) with two packages: `packages/client` (the app) and `packages/solid-livekit-components`. The API client (formerly the separate `stoat.js` package) is inside the app at `packages/client/src/lib`, imported as `@stoat/lib`. i18n uses Lingui from npm.

Feature modules are under `web/packages/client/components/` with path aliases in `web/packages/client/tsconfig.json`: `@revolt/app`, `@revolt/auth`, `@revolt/client`, `@revolt/common`, `@revolt/i18n`, `@revolt/instance`, `@revolt/keybinds`, `@revolt/markdown`, `@revolt/modal`, `@revolt/routing`, `@revolt/rtc`, `@revolt/state`, `@revolt/ui`.

Unit tests are Vitest files next to the code (`*.test.ts`). dablo keepers put their logic in small plain modules with tests, and keep the edits to upstream's components thin.

## SolidJS code conventions

- **Never destructure reactive props**: always use `splitProps` instead
- Follow the [Airbnb JavaScript style guide](https://github.com/airbnb/javascript) for naming
- 2-space indentation
- Avoid importing external libraries in more than one component; re-export where appropriate
- Import only types where necessary
- Use semantic HTML, ARIA labels, and keyboard navigation for accessibility
