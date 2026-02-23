# Technology Stack

**Analysis Date:** 2026-02-23

## Languages

**Primary:**
- **Rust** 1.92.0 - Backend microservices (`server/` crates), pinned in `server/.mise/config.toml`
- **TypeScript** 5.8.3 (web), ~4.5.4 (desktop) - Web frontend and desktop app
- **Go** 1.24.0 - LiveKit WebRTC voice/video server (`livekit/go.mod`)

**Secondary:**
- **JavaScript/JSX** - Babel macros, build scripts, configuration
- **TOML** - Configuration files (`Revolt.toml`, `.mise/config.toml`)

## Runtime

**Environment:**
- **Node.js** 25.4.0 - Web/desktop development and build (pinned in `server/.mise/config.toml`)
- **Tokio** 1.49.0 - Async runtime for Rust backend services
- **Docker** - Container orchestration for all services (defined in `docker-compose.yml`)

**Package Manager:**
- **pnpm** 10.28.1 (primary workspace) / 10.23.0 (web) / 10.18.1 (desktop) - JavaScript/TypeScript dependency management with lockfiles
- **Cargo** 1.92.0 - Rust package management with workspace configuration

## Frameworks

**Core HTTP/Web:**
- **Axum** 0.7.5 - Async HTTP server framework (Rust), primary framework for new services
  - `crates/delta` (REST API)
  - `crates/services/autumn` (file uploads)
  - `crates/services/january` (media proxy)
  - `crates/services/gifbox` (GIF/Tenor proxy)
- **Tower HTTP** 0.5.2 - HTTP utilities for CORS, tracing
- **Rocket** 0.5.1 - Legacy HTTP framework (used in delta for backward compatibility)

**WebSocket/Real-time:**
- **async-tungstenite** 0.17.0 - WebSocket client for bonfire
- **Gorilla WebSocket** (Go) - LiveKit's WebSocket transport

**Frontend:**
- **SolidJS** 1.9.6 - Reactive UI framework (`web/packages/client/`)
- **Vite** 5.4.19 (web) / 5.4.20 (desktop) - Module bundler and dev server
- **PandaCSS** 0.46.1 - CSS-in-JS for styling
- **Lingui** 5.3.1 - Internationalization (i18n) framework with SolidJS support

**Desktop:**
- **Electron** 38.1.2 - Desktop application runtime
- **Electron Forge** 7.9.0 - Build and packaging for distribution

**LiveKit Voice/Video:**
- **LiveKit Server** (Go fork) - Custom fork of livekit-server for voice/video conferencing
- **livekit-client** 2.13.0 - WebRTC client library
- **solid-livekit-components** workspace package - SolidJS bindings for LiveKit

**Testing:**
- **Vitest** 2.1.9 - Unit test framework (web/TypeScript)
- **Playwright** 1.52.0 - End-to-end testing framework
- **nextest** 0.9.122 - Faster Rust test runner (pinned in `server/.mise/config.toml`)

**Markdown/Content:**
- **Remark** + **Rehype** - Markdown processing pipeline
  - remark-parse, remark-gfm, remark-math, remark-breaks
  - rehype-highlight, rehype-katex, rehype-prism
- **Shiki** 1.29.2 - Syntax highlighting
- **KaTeX** 0.16.22 - Math rendering
- **ProseMirror** - Rich text editor core

**Build/Dev Tools:**
- **TypeScript Compiler** - Type checking (`pnpm test:typecheck`)
- **ESLint** 9.26.0 (web) / 8.57.1 (desktop) - Linting with SolidJS rules
- **Prettier** 3.5.3 (web) / 3.6.2 (desktop) - Code formatting with plugin support
- **Lingui CLI** - i18n message compilation and extraction

## Key Dependencies

**Critical Backend Services:**
- **mongodb** 3.1.0 - MongoDB driver (optional feature)
- **redis-kiss** 0.1.4 - Redis abstraction layer
- **fred** 8.0.1 - Redis client with subscriber support (bonfire)
- **amqprs** 1.7.0 - RabbitMQ/AMQP client
- **livekit-protocol** (fork) - Protocol buffers for LiveKit
- **livekit-api** - LiveKit room management API client
- **Authifier** 1.0.16 - Authentication/authorization library (custom, git-sourced)

**Error Handling & Observability:**
- **Sentry** 0.31.5 (web and backend) - Error tracking and performance monitoring
- **sentry-anyhow** 0.38.1 - Sentry integration for anyhow errors
- **OpenTelemetry** 0.31.0 + **opentelemetry-otlp** - Distributed tracing infrastructure
- **tracing** 0.1.44 - Instrumentation framework (Rust backend)
- **tracing-subscriber** 0.3.22 - Structured logging

**File Processing:**
- **image** 0.25.9 - Image processing and format detection
- **jxl-oxide** 0.12.5 - JPEG XL codec support
- **webp** 0.3.0 - WebP image codec
- **ffprobe** 0.4.0 - Video/audio metadata extraction
- **kamadak-exif** 0.5.4 - Image EXIF data parsing
- **infer** 0.16.0 - MIME type detection
- **revolt_clamav-client** 0.1.5 - ClamAV antivirus scanning

**S3/File Storage:**
- **revolt-files** crate - Custom S3 abstraction layer with MinIO support
- Uses endpoint/region/credentials from Revolt.toml configuration

**Query & State Management (Web):**
- **TanStack Query** (SolidJS) 5.76.0 - Server state management and caching
- **solid-js Router** 0.15.3 - Client-side routing
- **solid-forms** 0.5.2 - Form handling

**UI & Animation:**
- **Material Web Components** 2.3.0 - Material Design 3 components
- **solid-motionone** 1.0.4 - Animation library
- **@floating-ui/dom** 1.7.0 - Popover/tooltip positioning

**Internationalization:**
- **Lingui** ecosystem - i18n with message extraction and compilation
- **solid-primitives/i18n** 2.2.1 - SolidJS i18n utilities

**Other Critical Libraries:**
- **ulid** 1.0.0 (backend) / 2.4.0 (frontend) - ULID generation
- **UUID** 1.19.0 - UUID generation
- **nanoid** 0.4.0 - Nano ID generation
- **validator** 0.16.0 - Data validation
- **chrono** 0.4.15 - Date/time handling

## Configuration

**Environment:**
- **Revolt.toml** - Main server configuration file, supports merging with overrides
  - Location: `server/Revolt.toml` (dev), `config/Revolt.toml` (Docker)
  - Precedence: Compiled defaults → Test overrides → Revolt.toml → Revolt.overrides.toml → /Revolt.toml (container root)
  - Covers: Database URLs, Redis, RabbitMQ, S3, SMTP, LiveKit nodes, API settings, hCaptcha keys

- **.env.example** - Docker Compose environment template (mapped vars for VITE_*)
  - Key vars: `VITE_API_URL`, `VITE_SENTRY_DSN`, `VITE_HCAPTCHA_SITEKEY`

- **docker-compose.yml** - Service orchestration and networking
  - Services defined: api, events, autumn, january, gifbox, crond, pushd, voice-ingress, web, livekit, caddy

- **Server Tools:**
  - `server/.mise/config.toml` - Tool version pinning (Rust, Node, pnpm, cargo-nextest, git-town)
  - `.eslintrc.json` - Desktop linting rules
  - `.prettierrc` - Code formatting config

**Build:**
- **web packages tsconfig.json** - TypeScript paths and project references
- **Vite config** (web/packages/client/vite.config.ts) - Build optimization, SSR setup
- **server/Dockerfile** - Multi-stage Docker build for all Rust services
- **server/docker-bake.hcl** - BuildKit configuration for optimized builds
- **web/Dockerfile** - Frontend production build with Caddy reverse proxy

## Platform Requirements

**Development:**
- Node.js 25.4.0 or later (pnpm required)
- Rust 1.92.0 via rustup or mise
- Docker & Docker Compose (for local services: MongoDB, Redis, RabbitMQ, MinIO, Maildev)
- Go 1.24.0 (for LiveKit development)
- SMTP server (optional, Maildev provided in docker-compose)

**Production:**
- **Deployment target**: Docker containers or self-hosted Kubernetes
- All services packaged as Docker images built from `server/Dockerfile` and `web/Dockerfile`
- Reverse proxy: Caddy (`config/Caddyfile`) recommended for routing
- Runtime dependencies: MongoDB, Redis, RabbitMQ, S3-compatible storage (MinIO/AWS)
- Optional: LiveKit server (fork included in `livekit/`)

---

*Stack analysis: 2026-02-23*
