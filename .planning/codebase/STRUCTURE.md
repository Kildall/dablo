# Codebase Structure

**Analysis Date:** 2026-02-23

## Directory Layout

```
dablo/
├── server/                 # Rust backend monorepo
│   ├── crates/            # Cargo workspace members
│   │   ├── delta/         # REST API service (Rocket)
│   │   ├── bonfire/       # WebSocket server
│   │   ├── core/          # Shared libraries
│   │   │   ├── config/    # Config loading
│   │   │   ├── database/  # MongoDB + models
│   │   │   ├── models/    # API schemas
│   │   │   ├── permissions/  # Permission checking
│   │   │   ├── files/     # S3/MinIO operations
│   │   │   ├── result/    # Error types
│   │   │   ├── ratelimits/   # Rate limiting
│   │   │   ├── presence/  # User presence tracking
│   │   │   ├── parser/    # Text parsing utilities
│   │   │   └── coalesced/ # Event coalescing
│   │   ├── services/      # Specialized HTTP services
│   │   │   ├── autumn/    # File upload service
│   │   │   ├── january/   # Media proxy service
│   │   │   └── gifbox/    # GIF proxy service
│   │   └── daemons/       # Background workers
│   │       ├── crond/     # Scheduled cleanup
│   │       ├── pushd/     # Push notifications
│   │       └── voice-ingress/  # Voice events
│   ├── Cargo.toml         # Workspace config
│   └── Revolt.toml        # Local dev config
│
├── web/                   # SolidJS frontend monorepo
│   ├── packages/
│   │   ├── client/        # Main web app
│   │   │   ├── src/
│   │   │   │   ├── index.tsx         # Vite entry point
│   │   │   │   ├── Auth.tsx          # Auth page wrapper
│   │   │   │   ├── Interface.tsx     # App layout wrapper
│   │   │   │   ├── interface/        # Page components
│   │   │   │   │   ├── Discover.tsx
│   │   │   │   │   ├── Friends.tsx
│   │   │   │   │   ├── ServerHome.tsx
│   │   │   │   │   ├── channels/     # Channel UI components
│   │   │   │   │   ├── navigation/   # Sidebar, navigation
│   │   │   │   │   └── common/       # Shared page components
│   │   │   │   └── svg/              # SVG assets
│   │   │   ├── components/           # Feature modules (path aliased)
│   │   │   │   ├── app/              # @revolt/app - UI layout components
│   │   │   │   ├── auth/             # @revolt/auth - Auth flows
│   │   │   │   ├── client/           # @revolt/client - Client lifecycle, controllers
│   │   │   │   ├── common/           # @revolt/common - Shared utilities, hooks
│   │   │   │   ├── i18n/             # @revolt/i18n - i18n provider, locale strings
│   │   │   │   ├── keybinds/         # @revolt/keybinds - Keyboard shortcuts
│   │   │   │   ├── markdown/         # @revolt/markdown - Markdown rendering
│   │   │   │   ├── modal/            # @revolt/modal - Modal system
│   │   │   │   ├── routing/          # @revolt/routing - Router setup
│   │   │   │   ├── rtc/              # @revolt/rtc - Voice/video via LiveKit
│   │   │   │   ├── state/            # @revolt/state - Global state stores
│   │   │   │   └── ui/               # @revolt/ui - Design system components
│   │   │   ├── test/                 # Vitest unit tests
│   │   │   ├── e2e/                  # Playwright E2E tests
│   │   │   ├── tsconfig.json         # TypeScript config (defines path aliases)
│   │   │   ├── vite.config.ts        # Vite config
│   │   │   ├── vitest.config.ts      # Vitest config
│   │   │   ├── playwright.config.ts  # Playwright config
│   │   │   ├── panda.config.ts       # PandaCSS config
│   │   │   └── lingui.config.ts      # Lingui i18n config
│   │   ├── stoat.js/                 # TypeScript API SDK
│   │   │   └── src/
│   │   │       └── index.ts          # API client exports
│   │   ├── solid-livekit-components/ # SolidJS wrappers for LiveKit
│   │   ├── js-lingui-solid/          # Lingui i18n fork for SolidJS
│   │   └── solid-dnd-directive/      # Drag-and-drop utilities
│   ├── pnpm-workspace.yaml           # Workspace config
│   └── package.json                  # Root dependencies
│
├── desktop/                # Electron app
│   ├── src/
│   │   ├── main.ts         # Main process
│   │   ├── selector/       # Native module selection
│   │   ├── native/         # Native bindings
│   │   └── world/          # Preload scripts
│   └── out/                # Built app (gitignored)
│
├── android/                # Android native app
│   └── app/src/main/
│       ├── java/chat/stoat/   # Kotlin/Java source
│       └── sqldelight/        # SQLDelight DB schema
│
├── ios/                    # iOS native app
│
├── livekit/                # LiveKit WebRTC server (Go fork)
│   └── Dockerfile
│
├── config/                 # Docker Compose configs
│   ├── Caddyfile           # Reverse proxy routing
│   ├── Revolt.toml         # Docker compose config
│   └── livekit.yml         # LiveKit config
│
├── docs/                   # Documentation
│   └── revolt-toml-reference.md
│
├── docker-compose.yml      # Main infrastructure compose file
└── .planning/
    └── codebase/           # GSD analysis documents (this directory)
```

## Directory Purposes

### Backend Root

**`server/Cargo.toml`:**
- Workspace manifest defining all Rust crates
- Shared dependencies with pinned versions
- Workspace patches for forked dependencies

**`server/Revolt.toml`:**
- Local development configuration
- Overrides compiled defaults
- Contains: MongoDB URI, Redis host, RabbitMQ credentials, API keys
- NOT committed (sample: `.env.example`)

### Core Libraries

**`server/crates/core/database/`:**
- Purpose: Database abstraction and entity definitions
- Key files:
  - `models/` - 22 directories, one per entity (user, channel, server, message, etc)
  - `lib.rs` - Database trait implementation
  - `drivers/` - MongoDB driver setup
  - `amqp/` - RabbitMQ event publishing
  - `events/` - Event type definitions
  - `tasks/` - Background workers (message cleanup, etc)

**`server/crates/core/config/`:**
- Purpose: Configuration loading and validation
- Key files:
  - `lib.rs` - Reads from environment and TOML files
  - Exports global `async fn config() -> Settings`
  - Used by all services via `revolt_config::configure!(service_name)`

**`server/crates/core/models/`:**
- Purpose: API schema definitions
- Key files:
  - `v0/` - Current API version schemas
  - Types used for request/response serialization
  - Includes partial structs for PATCH endpoints

**`server/crates/core/permissions/`:**
- Purpose: Permission and role system
- Key files:
  - `impl.rs` - Permission checking logic
  - `models/` - Role, Permission enum types
  - `test.rs` - Permission test cases

**`server/crates/core/files/`:**
- Purpose: File storage abstraction
- Key files:
  - `repositories/` - S3 bucket abstractions
  - `implementation/` - MinIO/S3 implementations
  - Handles upload, download, metadata extraction

### Frontend Root

**`web/pnpm-workspace.yaml`:**
- Workspace manifest for pnpm
- Defines all packages and their dependencies
- Node linker: isolated (hoisted node_modules)

**`web/packages/client/`:**
- Location: Web app source code
- Entry: `src/index.tsx` → renders to `#app` in index.html
- Build output: `dist/` (gitignored, generated)
- Build: `pnpm build:web`
- Dev: `pnpm dev:web` on port 5173

### Frontend Components

All component packages under `web/packages/client/components/`:

**`components/app/`:**
- Main layout components
- Server/channel sidebar
- Message list and input
- Exported as `@revolt/app`

**`components/auth/`:**
- Authentication flows (login, register, password reset, MFA)
- Flows: FlowLogin, FlowCreate, FlowReset, etc
- Exported as `@revolt/auth`

**`components/client/`:**
- API client lifecycle management
- Controller class connecting to backend
- WebSocket management
- Exported as `@revolt/client`

**`components/state/`:**
- Global state stores using SolidJS signals
- Stores: Auth, Settings, Theme, Layout, Voice, Locale, etc
- `SyncWorker.tsx` - Bi-directional sync with backend
- Exported as `@revolt/state`

**`components/ui/`:**
- Design system components (buttons, cards, modals, inputs)
- Styled with PandaCSS
- Material Design integration (via mdui)
- Exported as `@revolt/ui`

**`components/routing/`:**
- Router setup and navigation
- Uses `@solidjs/router`
- Exported as `@revolt/routing`

**`components/modal/`:**
- Modal system (modals, toasts, dialogs)
- Global modal context provider
- Exported as `@revolt/modal`

**`components/i18n/`:**
- Internationalization setup
- Lingui message extraction
- Locale definitions
- Exported as `@revolt/i18n`

**`components/rtc/`:**
- Voice/video calling via LiveKit
- WebRTC connection management
- Exported as `@revolt/rtc`

**`components/markdown/`:**
- Markdown message rendering
- Text parsing for mentions, emojis
- Exported as `@revolt/markdown`

**`components/keybinds/`:**
- Keyboard shortcut definitions and handlers
- Exported as `@revolt/keybinds`

**`components/common/`:**
- Shared utilities and hooks
- Sound effects, notifications
- Exported as `@revolt/common`

### Frontend SDK

**`web/packages/stoat.js/src/`:**
- TypeScript API client types
- Export: API client class with methods for all endpoints
- No external dependencies (pure TS)
- Used by: web/packages/client and external integrations

## Key File Locations

### Entry Points

**Backend:**
- REST API: `server/crates/delta/src/main.rs` (port 14702)
- WebSocket: `server/crates/bonfire/src/main.rs` (port 14703)
- File upload: `server/crates/services/autumn/src/main.rs` (port 14704)
- Media proxy: `server/crates/services/january/src/main.rs` (port 14705)
- GIF proxy: `server/crates/services/gifbox/src/main.rs` (port 14706)

**Frontend:**
- Web app: `web/packages/client/src/index.tsx` (port 5173 dev, port 14701 docker)
- SDK: `web/packages/stoat.js/src/index.ts`

**Desktop:**
- Main process: `desktop/src/main.ts`

### Configuration

**Backend:**
- Defaults: `server/crates/core/config/src/lib.rs` (compiled-in Revolt.toml)
- Local: `server/Revolt.toml` (dev, gitignored)
- Docker: `config/Revolt.toml` (shared across services)

**Frontend:**
- TypeScript: `web/packages/client/tsconfig.json` (path aliases defined)
- Vite: `web/packages/client/vite.config.ts` (build config)
- PandaCSS: `web/packages/client/panda.config.ts` (styling config)
- i18n: `web/packages/client/lingui.config.ts` (translation config)

**Docker:**
- Compose: `docker-compose.yml` (all services)
- Reverse proxy: `config/Caddyfile` (routing rules)
- LiveKit: `config/livekit.yml` (WebRTC config)

### Core Logic

**Backend Permission System:**
- `server/crates/core/permissions/src/impl.rs`

**Backend Database Models:**
- `server/crates/core/database/src/models/` (22 entity directories)

**Backend API Routes:**
- `server/crates/delta/src/routes/mod.rs` (route mounting)
- `server/crates/delta/src/routes/*.rs` (individual route modules)

**Frontend Global State:**
- `web/packages/client/components/state/stores/index.ts` (state exports)
- `web/packages/client/components/state/SyncWorker.tsx` (sync logic)

**Frontend Styling:**
- System: PandaCSS
- Component library: Material Design (mdui)
- Styled components: `styled-system/jsx` in components
- CSS-in-JS at build time (Panda compiles to `.css`)

### Testing

**Backend:**
- Tests co-located with source files as `#[cfg(test)] mod tests`
- Run: `cargo nextest run`
- Integration tests: `server/tests/` (none visible in this structure)

**Frontend:**
- Unit tests: `web/packages/client/test/` (vitest)
- E2E tests: `web/packages/client/e2e/` (Playwright)
- Run: `pnpm test:suite` (unit), `pnpm test:e2e` (E2E)

## Naming Conventions

**Backend Files:**
- Rust module files: `snake_case.rs` (e.g., `websocket.rs`, `main.rs`, `users.rs`)
- Cargo crate names: `kebab-case` (e.g., `revolt-delta`, `revolt-bonfire`)
- Type definitions: `PascalCase` (e.g., `User`, `Channel`, `Message`)

**Frontend Files:**
- Component files: `PascalCase.tsx` (e.g., `App.tsx`, `Sidebar.tsx`, `ChannelPage.tsx`)
- Utility files: `camelCase.ts` (e.g., `useClient.ts`, `formatDate.ts`)
- Store files: `PascalCase.ts` (e.g., `Auth.ts`, `Settings.ts`)
- Hook files: `use` prefix + `PascalCase.ts` (e.g., `useAuth.ts`)

**Backend Directories:**
- Crate names: `kebab-case` (e.g., `services/autumn`)
- Module directories: `snake_case/` (e.g., `database/models/`)
- Group prefixes: None (flat structure within crates)

**Frontend Directories:**
- Feature modules: `kebab-case/` (e.g., `channels/`, `common/`)
- Component directories: `PascalCase/` when grouped (e.g., `voice/CallCard/`)
- Utility directories: `camelCase/` (e.g., `hooks/`, `utils/`)

## Where to Add New Code

### New Backend API Endpoint

1. Define request/response models in `server/crates/core/models/src/v0/` (new file if new entity)
2. Create database query methods in `server/crates/core/database/src/models/{entity}/mod.rs`
3. Add route handler in `server/crates/delta/src/routes/{category}.rs` (create if new category)
4. Add route mounting in `server/crates/delta/src/routes/mod.rs`
5. Add tests in handler file or separate `tests/` module

**Example:** Adding a new endpoint `/channels/{id}/messages/search`:
- Model: `server/crates/core/models/src/v0/messages.rs` → `SearchMessagesRequest`, `SearchMessagesResponse`
- Database: `server/crates/core/database/src/models/messages/mod.rs` → `fn search_messages(...)`
- Route: `server/crates/delta/src/routes/channels.rs` → add `#[get("/search")] async fn search_messages(...)`

### New Frontend Feature

1. Create feature directory under `web/packages/client/components/{feature}/`
2. Export from `web/packages/client/components/{feature}/index.ts`
3. If page-level, create in `web/packages/client/src/interface/{feature}/Page.tsx`
4. Add routing in `web/packages/client/src/index.tsx` → Router definition
5. Add state store if needed: `web/packages/client/components/state/stores/{Feature}.ts`
6. Create tests in `web/packages/client/test/{feature}.test.ts`

**Example:** Adding a new "Guilds" page feature:
- Components: `web/packages/client/components/app/GuildList.tsx`, `GuildCard.tsx`
- Page: `web/packages/client/src/interface/GuildsPage.tsx`
- Routing: Add route `/guilds` in main Router
- State: Optional - add `Guilds.ts` if complex cached state needed

### New Background Worker

1. Create new daemon crate: `server/crates/daemons/{worker-name}/`
2. Follow pattern: `main.rs` with config, database connection, async loop
3. Add to workspace `Cargo.toml` members list
4. Docker: Add service to `docker-compose.yml` if needed

**Example:** Adding a "daily-stats" daemon:
- Structure: `server/crates/daemons/daily-stats/src/main.rs`
- Connects to database, runs aggregation query daily
- Publishes stats event to RabbitMQ

### New Service (Specialized HTTP Server)

1. Create crate: `server/crates/services/{name}/`
2. Use Axum template from `january/` or `autumn/`
3. Add to workspace members
4. Add Docker service + Caddyfile routing

## Special Directories

**`server/Cargo.toml` Workspace:**
- Generated: No (source of truth for crate members)
- Committed: Yes
- Defines:
  - All crates in `members`
  - Shared dependencies with versions
  - Build profiles (LTO for release)
  - Workspace patches for forked crates

**`web/node_modules/`:**
- Generated: Yes (by pnpm)
- Committed: No (in .gitignore)
- Restored: By `pnpm i --frozen-lockfile`

**`web/packages/client/dist/`:**
- Generated: Yes (by Vite during `pnpm build:web`)
- Committed: No (in .gitignore)
- Contents: Production build artifacts (index.html, JS chunks, CSS, assets)

**`server/target/`:**
- Generated: Yes (by cargo)
- Committed: No (in .gitignore)
- Contains: Compiled binaries, intermediate artifacts

**`web/packages/client/styled-system/`:**
- Generated: Yes (by PandaCSS during build)
- Committed: No (in .gitignore)
- Contains: Generated CSS utilities and styled-jsx output

**`web/packages/client/components/i18n/locales/`:**
- Generated: Partially (message extracts generated, translations manual)
- Committed: Yes (translation files)
- Contents: `.po` files per language (Lingui format)
- Run: `pnpm lingui extract` to regenerate message catalog

---

*Structure analysis: 2026-02-23*
