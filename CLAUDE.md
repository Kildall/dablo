<!-- BEGIN upstream-refresh banner -->
## Branch `upstream-refresh`: read this first

- `server/`, `web/`, `desktop/`, `livekit/` are pristine upstream subtrees at the versions in `scripts/refresh/pins.env`. Change nothing inside them except as a named dablo commit from plans 2-5.
- Never bump version files or release-please manifests inside them; the "Versioning" section below is suspended on this branch.
- dablo's server image build lives in `docker/` (`server.Dockerfile`, `docker-bake.hcl`). The web image is upstream's `web/Dockerfile`: it serves on port 5000, is configured by `VITE_*` env at start, and does not read `Revolt.toml`.
- `web/packages/stoat.js` and `web/packages/js-lingui-solid` no longer exist (the SDK is at `web/packages/client/src/lib`).
- Root `docker-compose.yml`, `push-images.sh`, `.env.example`, `config/` and the README quick-start still describe the old layout and do not work against this tree. Updating them is plan 6 work (`config/Revolt.toml`: plan 2).
- How to test: CI workflows on push; the Pi test stack in `teststack/` (see its README); `bats -r tests` from the repo root (plain `bats tests/` runs nothing).
- Never run the `Desktop` workflow expecting artifacts only: on `main` it creates a draft release.
- Design and plans: `docs/superpowers/`.
<!-- END upstream-refresh banner -->

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Stoatchat — an open-source chat platform (Revolt fork). This is a monorepo containing four major components:

- **server/** — Backend microservices in Rust (Axum, MongoDB, Redis, RabbitMQ, MinIO)
- **web/** — Web frontend in SolidJS (Vite, PandaCSS, TanStack Query, Lingui i18n)
- **desktop/** — Electron desktop app wrapping the web client
- **livekit/** — LiveKit WebRTC voice/video server (Go fork of livekit-server)

## Common Commands

### Full Stack (Docker)

```bash
cp .env.example .env
docker compose up -d        # Start all services
# Web: http://localhost:14701  API: http://localhost:14702
```

### Backend (Rust) — run from `server/`

```bash
cargo build                              # Build all crates
cargo clippy                             # Lint
cargo fmt --check                        # Format check
cargo fmt                                # Apply formatting
TEST_DB=REFERENCE cargo nextest run      # Run tests (reference DB, no external deps)
TEST_DB=MONGODB cargo nextest run        # Run tests (MongoDB, requires Docker services)

# Run specific tests
cargo nextest run test_name              # By name (substring match)
cargo nextest run -p revolt-delta        # By crate
cargo nextest list                       # List all tests

# Run individual services
cargo run --bin revolt-delta             # REST API        :14702
cargo run --bin revolt-bonfire           # WebSocket events :14703
cargo run --bin revolt-autumn            # File server      :14704
cargo run --bin revolt-january           # Proxy server     :14705
cargo run --bin revolt-gifbox            # Tenor proxy      :14706
```

The server uses `mise` as a task runner. Tool versions are pinned in `server/.mise/config.toml` (Rust 1.92.0, cargo-nextest 0.9.122). Key tasks: `mise run build`, `mise run test`, `mise run check`, `mise run start` (starts Docker + builds + runs all services).

#### Admin CLI

`revolt-delta` doubles as an admin CLI (requires running MongoDB):

```bash
cargo run --bin revolt-delta admin user promote <user_id>
cargo run --bin revolt-delta admin user demote <user_id>
cargo run --bin revolt-delta admin user list-admins
cargo run --bin revolt-delta admin invite create [--code CODE] [--max-uses N] [--expires ISO8601]
cargo run --bin revolt-delta admin invite list
cargo run --bin revolt-delta admin invite revoke <code>
```

### Web Frontend — run from `web/`

```bash
pnpm i --frozen-lockfile
pnpm build:deps              # Build SDK and internal deps first (required before dev)
pnpm dev:web                 # Vite dev server on :5173

pnpm build:web               # Production build
pnpm build:hosted            # Production build with /app base path
pnpm start:web               # Serve built dist (vite preview on :4173)

pnpm lint                    # ESLint with auto-fix
pnpm fmt                     # Prettier format
pnpm test:typecheck          # TypeScript check
pnpm test:lint               # Lint check (no fix)
pnpm test:fmt                # Format check
pnpm test:suite              # Vitest unit tests (watch mode)
pnpm test:coverage           # Coverage report
pnpm test:e2e                # Playwright E2E (needs built app; runs Chromium + Firefox)
pnpm lingui                  # Compile + extract i18n messages

# Run specific unit tests
pnpm test:suite -- path/to/test.ts       # Specific file
pnpm test:suite -- -t "pattern"          # By name pattern
```

**Local dev env setup**: To run `pnpm dev:web` against a local backend, copy the client env file:
```bash
cp web/packages/client/.env.example web/packages/client/.env
```
This sets `VITE_API_URL`, `VITE_WS_URL`, `VITE_MEDIA_URL`, `VITE_PROXY_URL` to localhost ports.

### Desktop — run from `desktop/`

```bash
pnpm i --frozen-lockfile
pnpm start                                          # Launch dev app
pnpm start -- --force-server http://localhost:5173   # Point at local web dev
pnpm package                                         # Bundle
pnpm make                                            # Build distributables
```

### Browser Testing

```bash
chromium-browser --remote-debugging-port=9222 --no-first-run --no-default-browser-check &>/dev/null &
```

## Architecture

### Backend Service Architecture

The Rust backend is a Cargo workspace (`server/Cargo.toml`) with these key areas:

- **`crates/delta`** — REST API server (main HTTP entry point, also the admin CLI). Exposes `/swagger/` for OpenAPI docs and `/metrics` for Prometheus.
- **`crates/bonfire`** — WebSocket event server for real-time messaging
- **`crates/core/`** — Shared libraries: `database` (MongoDB abstractions), `models` (API schemas), `permissions`, `config`, `files` (S3/encryption), `presence`, `ratelimits`, `result` (error types)
- **`crates/services/`** — `autumn` (file uploads), `january` (link/media proxy), `gifbox` (Tenor GIF proxy)
- **`crates/daemons/`** — `crond` (scheduled cleanup), `pushd` (push notifications), `voice-ingress` (voice event processing)

#### Configuration Loading Order

Configuration merges in this order (each layer overrides the previous):

1. Compiled-in defaults — `server/crates/core/config/Revolt.toml`
2. If `TEST_DB` is set: `Revolt.test.toml` (compiled-in) + `Revolt.test-overrides.toml` (searched upward from cwd)
3. `Revolt.toml` (searched upward from cwd) → `Revolt.overrides.toml` → `/Revolt.toml` (Docker container root)

Key files: `server/Revolt.toml` (local dev), `config/Revolt.toml` (Docker Compose), `Revolt.overrides.toml` (personal, gitignored). Full reference in `docs/revolt-toml-reference.md`.

### Web Frontend Architecture

SolidJS SPA using pnpm workspaces (`web/pnpm-workspace.yaml`). The main app is in `web/packages/client/`. Internal packages:

- **`packages/stoat.js/`** — TypeScript SDK for the backend API
- **`packages/solid-livekit-components/`** — SolidJS wrappers for LiveKit voice/video
- **`packages/js-lingui-solid/`** — Lingui i18n fork for SolidJS
- **`packages/solid-dnd-directive/`** — Drag-and-drop directive

`pnpm build:deps` builds all of these plus compiles Lingui messages — must be run before `pnpm dev:web`.

The client app uses path aliases for feature modules (defined in `tsconfig.json`):
`@revolt/app`, `@revolt/auth`, `@revolt/client`, `@revolt/common`, `@revolt/i18n`, `@revolt/keybinds`, `@revolt/markdown`, `@revolt/modal`, `@revolt/routing`, `@revolt/rtc`, `@revolt/state`, `@revolt/ui`

These all resolve to directories under `web/packages/client/components/`.

**Production container**: The web Docker container uses runtime config injection — `docker-entrypoint.sh` reads `Revolt.toml` via `yq` and injects `window.__ENV__` into `index.html` at startup. `VITE_*` env vars override the TOML values. The production build does **not** bake in Vite env vars.

### Reverse Proxy (Caddy)

`config/Caddyfile` routes: `/api/*` → delta, `/ws` → bonfire, `/autumn/*` → autumn, `/january/*` → january, everything else → web.

### Port Map (Development)

| Service | Port |
|---------|------|
| Web | 14701 |
| API (delta) | 14702 |
| Events (bonfire) | 14703 |
| Files (autumn) | 14704 |
| Proxy (january) | 14705 |
| GIF (gifbox) | 14706 |
| MongoDB | 27017 |
| Redis | 6379 |
| RabbitMQ | 5672 (AMQP), 15672 (mgmt) |
| MinIO | 14009 (API), 14010 (console) |
| Maildev | 14025 (SMTP), 14080 (web) |
| LiveKit | 7880 |

## Versioning

This project uses **Semantic Versioning** and **release-please** with Conventional Commits. When modifying deployment-related files (CI workflows, Dockerfiles, build configs, forge config, etc.), you MUST bump the patch version of the affected component:

| Component | Version file(s) | Release type |
|-----------|-----------------|--------------|
| **desktop/** | `desktop/package.json` + `desktop/.release-please-manifest.json` | `node` |
| **web/** | `web/package.json` + `web/.release-please-manifest.json` | `node` |
| **server/** | `server/version.txt` + `server/.release-please-manifest.json` (+ all Cargo.toml via release-please `extra-files`) | `simple` |
| **livekit/** | `livekit/version/version.go` | `goreleaser` |

Both the version in the package/version file AND the `.release-please-manifest.json` must be updated together. For server, only update `version.txt` and the manifest — release-please handles propagating to Cargo.toml files.

## SolidJS Code Conventions

- **Never destructure reactive props** — always use `splitProps` instead
- Follow the [Airbnb JavaScript style guide](https://github.com/airbnb/javascript) for naming
- 2-space indentation
- Avoid importing external libraries in more than one component; re-export where appropriate
- Import only types where necessary (e.g., `stoat.js` types in `@revolt/ui`)
- Use semantic HTML, ARIA labels, and keyboard navigation for accessibility
