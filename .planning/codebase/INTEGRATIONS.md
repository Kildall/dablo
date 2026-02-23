# External Integrations

**Analysis Date:** 2026-02-23

## APIs & External Services

**Tenor (GIF Search):**
- Service: Tenor GIF search API
- What it's used for: GIF search and trending results in chat
- SDK/Client: Manual HTTP via `reqwest` crate
- Integration: `crates/services/gifbox/` (standalone service)
- Config: `api.security.tenor_key` in `Revolt.toml`
- Routes: `/search`, `/trending`, `/categories`

**Stripe (Payment Processing):**
- Service: Stripe payment processing (web frontend integration)
- What it's used for: Subscription/monetization handling
- SDK/Client: `@stripe/stripe-js` 7.3.1, `solid-stripe` 0.7.5 (web)
- Config: Not exposed in backend config (client-side only)
- Location: `web/packages/client/` dependencies

**Sentry (Error Tracking & APM):**
- Service: Sentry error tracking and performance monitoring
- What it's used for: Production error tracking, performance monitoring, release tracking
- SDK/Client:
  - Backend: `sentry` 0.31.5, `sentry-anyhow` 0.38.1 (Rust)
  - Frontend: `@sentry/browser` 8.55.0 (web)
- Config:
  - Backend: Configured via `revolt-config` crate (sentry feature enabled by default)
  - Frontend: `VITE_SENTRY_DSN`, `VITE_SENTRY_TUNNEL` environment vars
- How to use: Set `VITE_SENTRY_DSN` in `.env` or `docker-compose.yml`

**LiveKit (Voice/Video Conferencing):**
- Service: Custom fork of LiveKit for WebRTC voice/video
- What it's used for: Real-time voice calls, video conferencing, screen sharing
- SDK/Client:
  - Frontend: `livekit-client` 2.13.0, `@livekit/components-core` 0.9.3
  - Backend: `livekit-protocol`, `livekit-api`, custom fork in `livekit/`
- Config:
  - Server: `api.livekit.nodes` section in `Revolt.toml` with URL, key, secret, and geolocation (lat/lon)
  - Example: `[api.livekit.nodes.worldwide]` with key/secret pair
  - Frontend: Public URLs under `hosts.livekit`
- Routes: WebSocket endpoint at `/livekit` (via Caddy reverse proxy)
- Deployment: Included fork in `livekit/` directory, runs on port 7880 with Redis coordination

**hCaptcha (Bot Protection):**
- Service: hCaptcha CAPTCHA verification
- What it's used for: User registration bot prevention
- SDK/Client: `solid-hcaptcha` 0.4.0 (SolidJS component)
- Config:
  - `api.security.hcaptcha_key` (server verification key)
  - `api.security.hcaptcha_sitekey` (client-side key)
  - Front-end overrides: `VITE_HCAPTCHA_SITEKEY` environment var
- Location: `web/packages/client/` for component usage
- Config file: `server/crates/core/config/Revolt.toml` defines keys

## Data Storage

**Databases:**
- **MongoDB**
  - Provider: MongoDB Community/Atlas
  - Connection: `mongodb://` URL in `database.mongodb` config
  - Default dev: `mongodb://127.0.0.1:27017`
  - Docker: `mongo:latest` service in docker-compose.yml
  - Client: `mongodb` crate 3.1.0 (optional feature)
  - Feature: `mongodb` flag enables MongoDB in `revolt-database`

- **Redis**
  - Provider: KeyDB (drop-in Redis replacement) or Redis
  - Connection: `redis://` URL in `database.redis` config
  - Default dev: `redis://127.0.0.1:6379/`
  - Docker: `eqalpha/keydb` service in docker-compose.yml
  - Clients:
    - `redis-kiss` 0.1.4 - Custom abstraction layer
    - `fred` 8.0.1 - Full-featured Redis client with pub/sub (bonfire)
  - Uses: Caching, rate limiting, pub/sub messaging, presence tracking

**File Storage:**
- **S3 Protocol Storage (MinIO or AWS S3)**
  - Service: Configurable S3-compatible storage
  - Config section: `files.s3` in `Revolt.toml`
  - Fields: `endpoint`, `region`, `access_key_id`, `secret_access_key`, `default_bucket`
  - Default dev: MinIO on `http://127.0.0.1:14009` with credentials `minioautumn:minioautumn`
  - Docker: `minio/minio` service with bucket initialization via `minio/mc`
  - Default bucket: `revolt-uploads`
  - Client: `revolt-files` crate (custom S3 abstraction with encryption support)
  - Service: `crates/services/autumn/` handles file uploads and processing

**Caching:**
- **Redis** - Primary caching layer via `moka` crate (in-memory) and Redis (distributed)
- **LRU in-memory caches** - `lru` 0.7.0+ in multiple services for hot data
- **LRU with TTL** - `lru_time_cache` 0.11.11 for time-based expiration

## Message Queue

**RabbitMQ:**
- Service: RabbitMQ message broker
- Connection: AMQP endpoint configured in `rabbit.host` and `rabbit.port`
- Default dev: `rabbit:5672` (Docker) or `127.0.0.1:5672`
- Client: `amqprs` 1.7.0 - Async AMQP protocol library
- Management UI: RabbitMQ management available on port 15672 (default docker-compose)
- Uses: Event distribution, async task queues, pub/sub between services
- Services using RabbitMQ:
  - `crates/delta` - Event publishing from REST API
  - `crates/daemons/pushd` - Push notification daemon
  - `crates/daemons/voice-ingress` - Voice event processing

## Authentication & Identity

**Auth Provider:**
- **Authifier** (custom fork) 1.0.16 - In-house authentication system
  - Implementation: Custom Rust library with OAuth2-like flows
  - Crate: `authifier` external dependency, vendored via git
  - Routes exposed via delta: `/auth/account`, `/auth/session`, `/auth/mfa`
  - Database: Uses MongoDB via `authifier/database-mongodb` feature
  - Supports: Email/password, 2FA (MFA), session management
  - Frontend integration: `stoat.js` SDK handles auth token management

**Account Management:**
- Located in: `crates/delta/src/routes/auth/`
- Handles: User registration, login, account deletion, username changes
- Uses: Authifier for core auth, custom endpoints for additional Stoat features

## Monitoring & Observability

**Error Tracking:**
- **Sentry** 0.31.5 (configured in `revolt-config` crate)
  - Setup: Feature enabled by default (`sentry` feature in Cargo.toml)
  - Backend: Captures panics, errors via `sentry-anyhow` integration
  - Frontend: Catches JavaScript errors, tracks performance
  - Configuration: Environment-specific DSN via `VITE_SENTRY_DSN`

**Logs:**
- **Approach**: Structured logging via `tracing` crate ecosystem
- **Collectors**:
  - `tracing-subscriber` - Formats and filters logs
  - `env_logger` - Legacy logging compatibility
  - `pretty_env_logger` - Pretty-printed console logs (dev)
- **Tracing**: OpenTelemetry-compatible for distributed tracing
- **OpenTelemetry**:
  - Exporters: `opentelemetry-otlp` 0.31.0 for OTLP protocol
  - Appender: `opentelemetry-appender-tracing` for log correlation
- **Metrics**: Prometheus metrics exposed at `/metrics` on delta service

**APM/Performance:**
- OpenTelemetry SDK for span tracking
- Sentry for RUM (Real User Monitoring) on web frontend
- Prometheus metrics on backend (via `rocket_prometheus` in legacy code)

## CI/CD & Deployment

**Hosting:**
- **Containerized deployment** - Docker images for all services
- **Docker Compose** - Local development orchestration
- **Caddy** - Reverse proxy for production (v2-alpine)
  - Config: `config/Caddyfile`
  - Routes: `/api/*` → delta, `/ws` → bonfire, `/autumn/*` → autumn, `/january/*` → january, `/` → web

**CI Pipeline:**
- **GitHub Actions** (inferred from `.env.example` and docker-compose setup)
- **Build targets**: Multi-stage Docker builds via `server/Dockerfile` and `web/Dockerfile`
- **Server build stages**:
  - `api` (delta)
  - `events` (bonfire)
  - `autumn` (file service)
  - `january` (proxy service)
  - `gifbox` (GIF service)
  - `crond` (scheduled tasks)
  - `pushd` (push notifications)
  - `voice-ingress` (voice event daemon)
- **Web build**: Static site with runtime config injection via `docker-entrypoint.sh`

## Environment Configuration

**Required env vars (for local development):**
- `VITE_API_URL` - Backend API endpoint (required, no Revolt.toml equivalent)
- `MONGODB_URL` or configured in `server/Revolt.toml`
- `REDIS_URL` or configured in `server/Revolt.toml`
- `RABBITMQ_HOST` or configured in `server/Revolt.toml`
- `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` for S3 storage

**Optional env vars:**
- `VITE_WS_URL` - WebSocket endpoint (defaults to Revolt.toml)
- `VITE_MEDIA_URL` - Media/file server endpoint (defaults to Revolt.toml)
- `VITE_PROXY_URL` - Proxy server endpoint (defaults to Revolt.toml)
- `VITE_HCAPTCHA_SITEKEY` - hCaptcha site key (defaults to Revolt.toml)
- `VITE_SENTRY_DSN` - Sentry error tracking DSN
- `VITE_SENTRY_TUNNEL` - Sentry tunnel endpoint
- `VITE_CFG_MAX_REPLIES`, `VITE_CFG_MAX_ATTACHMENTS`, `VITE_CFG_MAX_EMOJI`, `VITE_CFG_MAX_FILE_SIZE`

**Secrets location:**
- `.env` file (not committed, created from `.env.example`)
- `Revolt.overrides.toml` (gitignored, local development overrides)
- Docker secrets should be injected at container startup
- Sensitive keys: hCaptcha, Sentry DSN, S3 credentials, LiveKit secrets

## Webhooks & Callbacks

**Incoming Webhooks:**
- Not explicitly detected in codebase - may be added via Revolt integration plugins

**Outgoing Webhooks:**
- **RabbitMQ events** - Services publish events to message queue for consumption
- **Sentry events** - Automatic error event reporting
- **Email notifications** - SMTP integration via `lettre` 0.10.0-alpha (not fully visible in scanned files)

**Real-time Events:**
- **Bonfire WebSocket** - Primary real-time event distribution
  - Location: `crates/bonfire/`
  - Subscribes to Redis pub/sub for event propagation
  - Delivers events to connected WebSocket clients
  - Protocol: Custom Stoat binary or JSON format

## Configuration File Locations

- `server/Revolt.toml` - Development server config
- `config/Revolt.toml` - Docker Compose overrides
- `config/Caddyfile` - Reverse proxy routing
- `config/livekit.yml` - LiveKit server configuration
- `.env.example` - Environment variable template
- `server/.mise/config.toml` - Tool pinning

---

*Integration audit: 2026-02-23*
