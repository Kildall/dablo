# Architecture

**Analysis Date:** 2026-02-23

## Pattern Overview

**Overall:** Microservices monorepo with distinct frontend/backend separation and service-oriented backend architecture.

**Key Characteristics:**
- Multiple independent backend services written in Rust using Axum/Rocket web frameworks
- WebSocket-first real-time messaging with pub/sub via Redis
- Reactive SolidJS frontend with strict SPA architecture
- Message-based async communication via RabbitMQ (AMQP)
- Configuration-driven deployment with environment variable overrides

## Layers

**Backend Services Layer:**
- Purpose: Handle API requests, real-time events, file operations, and background tasks
- Location: `server/crates/`
- Contains: REST endpoints, WebSocket handlers, background workers, database queries
- Depends on: Core shared libraries, Database, Redis, RabbitMQ, MinIO
- Used by: Web frontend, desktop app, mobile clients, external APIs

**Core Shared Libraries:**
- Purpose: Shared types, database models, permissions, configuration, error handling
- Location: `server/crates/core/`
- Contains:
  - `database/` - MongoDB abstractions and entity models
  - `models/` - API schemas and request/response types
  - `permissions/` - Permission checking and role enforcement
  - `config/` - Configuration loading and validation
  - `files/` - S3/MinIO file operations
  - `result/` - Error types and error conversion
  - `ratelimits/` - Rate limiting rules and enforcement
  - `presence/` - User presence tracking
- Depends on: External crates (serde, tokio, mongodb, etc)
- Used by: All backend services

**Database Access Layer:**
- Purpose: MongoDB abstraction, model persistence, event emission
- Location: `server/crates/core/database/`
- Contains:
  - `models/` - Entity definitions (User, Channel, Server, Message, etc)
  - `drivers/` - Database driver implementations
  - `amqp/` - Event publishing to RabbitMQ
  - `events/` - Event types (EventV1, ClientMessage)
  - `tasks/` - Background task workers
- Depends on: MongoDB client, serde, tokio
- Used by: All API services, background workers

**Frontend Application Layer:**
- Purpose: User interface, client-side state, auth flows, real-time synchronization
- Location: `web/packages/client/`
- Contains: Components, routing, state management, API integration
- Depends on: stoat.js SDK, TanStack Query, SolidJS, LiveKit
- Used by: End users (browser), embedded in desktop and mobile apps

**Frontend State Management:**
- Purpose: Global application state, caching, synchronization
- Location: `web/packages/client/components/state/`
- Contains:
  - `SyncWorker.tsx` - Bi-directional sync with backend
  - `stores/` - Individual state stores (Auth, Layout, Theme, Settings, Voice, etc)
- Depends on: Solid.js reactivity, WebSocket (via client), localStorage
- Used by: All UI components

**Frontend SDK:**
- Purpose: Type-safe API client for backend REST and WebSocket APIs
- Location: `web/packages/stoat.js/`
- Contains: TypeScript types, API client methods, WebSocket client
- Depends on: None (only types and HTTP primitives)
- Used by: web/packages/client, external integrations

## Data Flow

**User Authentication Flow:**

1. User enters credentials in FlowLogin component (`web/packages/client/components/auth/src/flows/FlowLogin.tsx`)
2. Credentials sent to delta REST API `/auth/login` endpoint
3. Delta queries MongoDB for user, validates password via authifier
4. Session token returned and stored in state (`Auth` store)
5. Client initiates WebSocket connection to bonfire with session token
6. Bonfire verifies token via Redis cache, establishes persistent connection
7. Client can now send/receive real-time messages

**Message Send Flow:**

1. User types message in UI, submits
2. Message stored optimistically in client cache
3. HTTP POST to delta `/channels/{id}/messages` with message content
4. Delta validates permissions via `revolt-permissions` crate
5. MongoDB insert triggers event emission to RabbitMQ
6. Bonfire listens on RabbitMQ, broadcasts to all connected clients in channel
7. WebSocket frames delivered to subscribers
8. Client state updated via SyncWorker, UI re-renders

**File Upload Flow:**

1. User selects file in UI, initiates upload via autumn service
2. File sent to autumn `/upload` endpoint (POST with multipart)
3. Autumn validates file type via ClamAV (virus scan)
4. Extracts metadata (EXIF, dimensions, MIME type)
5. Uploads to MinIO S3-compatible storage
6. Returns file metadata + attachment URL
7. Client attaches file_id to message and sends normal message flow
8. Other clients download via `GET /autumn/{attachment_id}`

**Voice/Video Flow:**

1. Client initiates call, emits `StartCall` event to WebSocket
2. Bonfire broadcasts to all users in channel
3. Client contacts LiveKit server directly with session token
4. Establishes peer connections for audio/video
5. Presence updated in Redis to mark user as in-call
6. Desktop/mobile clients managed by their own WebRTC layers

**State Management:**

The frontend uses a pull-based sync model:
- `SyncWorker` maintains a WebSocket connection to bonfire
- Receives events as JSON frames (user_update, message_new, presence_change, etc)
- Dispatches to relevant state stores
- Stores convert events to cached state
- SolidJS reactivity triggers component re-renders
- No Redux/Vuex - uses SolidJS signals directly

## Key Abstractions

**Service Definition:**

Each backend service (delta, bonfire, autumn, january, gifbox) follows this pattern:
```
main.rs - Entry point
  ├─ Logging + environment config via revolt_config::configure!()
  ├─ Database connection (MongoDB via DatabaseInfo::Auto)
  ├─ Router setup (Rocket/Axum)
  └─ TCP listener + server bind
```

**Database Models:**

Located in `server/crates/core/database/src/models/`:
```
User { id, username, email, discriminator, avatar, ... }
Server { id, owner_id, channels: Vec<ChannelId>, ... }
Channel { id, server_id, name, description, ... }
Message { id, channel_id, author_id, content, attachments, ... }
```

Models are query-able via Database trait methods:
```rust
db.find_user_by_id(user_id).await
db.insert_message(message_data).await
db.update_server(server_id, updates).await
```

**Permission Model:**

File: `server/crates/core/permissions/src/`

Permissions are checked via:
```rust
// Get user's role in server
let member = db.fetch_member(user_id, server_id).await;
let role = db.fetch_role(member.role_id).await;

// Check permission
if role.permissions.has(Permission::SendMessage) {
  // Allow action
}
```

**Error Handling:**

All errors standardized via `revolt_result::Error`:
```rust
create_error!(NotFound, "User not found");
create_database_error!("find_user", "users");
create_error!(MissingPermission, "Cannot perform action");
```

Errors serialized to JSON with `type` and `message` fields for API responses.

**Configuration System:**

Layered configuration loading (`server/crates/core/config/src/lib.rs`):

1. Compiled-in defaults from `Revolt.toml`
2. `TEST_DB` environment variable → load test overrides
3. Filesystem search (cwd up to root) for `Revolt.toml`
4. Overlay with `Revolt.overrides.toml` (personal, gitignored)
5. `/Revolt.toml` in Docker containers
6. Environment variables override all

Accessed via: `let config = config().await;`

## Entry Points

**Backend REST API (delta):**
- Location: `server/crates/delta/src/main.rs`
- Triggers: HTTP requests on port 14702
- Responsibilities:
  - Route incoming HTTP requests
  - Validate auth tokens
  - Query/mutate data via database
  - Emit events to RabbitMQ
  - Return JSON responses with OpenAPI documentation at `/swagger`

**Backend WebSocket (bonfire):**
- Location: `server/crates/bonfire/src/main.rs`
- Triggers: WebSocket upgrade on port 14703
- Responsibilities:
  - Accept WebSocket connections
  - Validate client token via Redis
  - Subscribe to Redis pub/sub channels
  - Broadcast messages to connected clients
  - Track presence (heartbeat monitoring)
  - Route client commands to state changes

**File Service (autumn):**
- Location: `server/crates/services/autumn/src/main.rs`
- Triggers: HTTP POST/GET on port 14704
- Responsibilities:
  - Accept file uploads with validation
  - Scan with ClamAV, extract metadata
  - Upload to MinIO S3 storage
  - Serve downloads with caching headers

**Media Proxy (january):**
- Location: `server/crates/services/january/src/main.rs`
- Triggers: HTTP GET on port 14705
- Responsibilities:
  - Fetch and cache remote URLs
  - Extract metadata (Open Graph, images)
  - Proxy requests to prevent direct client→external exposure
  - Serve embedded content with size limits

**GIF Proxy (gifbox):**
- Location: `server/crates/services/gifbox/src/main.rs`
- Triggers: HTTP GET on port 14706
- Responsibilities:
  - Search and proxy Tenor GIF API
  - Cache popular GIFs locally
  - Return GIF metadata and URLs

**Web Frontend:**
- Location: `web/packages/client/src/index.tsx`
- Triggers: Browser page load
- Responsibilities:
  - Initialize Solid.js app
  - Setup contexts (state, client, modals, i18n)
  - Render routing layer
  - Connect to WebSocket via stoat.js
  - Manage global state and persistence

**Desktop App:**
- Location: `desktop/src/`
- Triggers: Electron main process
- Responsibilities:
  - Load web frontend in Electron window
  - Provide native platform integrations
  - Bridge to system APIs (notifications, file dialogs)

## Error Handling

**Strategy:** Standardized error responses with type discrimination

**Patterns:**

Backend error responses (HTTP):
```json
{
  "type": "NotFound",
  "message": "User not found"
}
```

WebSocket error frames:
```json
{
  "type": "Error",
  "error": {
    "type": "Unauthorized",
    "message": "Invalid session token"
  }
}
```

Frontend error handling:
- Caught at highest component level via error boundaries
- User-facing error dialogs via modal system
- Network errors trigger reconnection logic
- Failed mutations rolled back in optimistic updates

Database errors automatically reported to Sentry via `revolt_config::capture_internal_error!()`.

## Cross-Cutting Concerns

**Logging:**

- Backend: `tracing` + `tracing-subscriber` (structured logs to stderr)
- Frontend: `console.log/error/warn`
- Centralized via Docker `compose up` - logs aggregated to stdout

**Validation:**

- Backend: `validator` crate with custom rules, checked in handlers
- Frontend: Real-time UI validation (regex/length), server-side source of truth
- Example: Username must match pattern `^[\w-]{2,32}$`

**Authentication:**

- Sessions: Token stored in browser localStorage (key: `auth`)
- Backend validation: Check token in Redis cache via `revolt-presence` crate
- WebSocket: Token passed as query param `?token=xyz`
- Rate limiting: Per-user/IP via token bucket in Redis

**Authorization:**

- Channel actions: Check user's role in channel's parent server
- Server actions: Check server membership + role
- User actions: Check ownership or admin status
- Permissions bitmap: `u64` where each bit is a permission (SEND_MESSAGE, MANAGE_ROLES, etc)

**Real-time Sync:**

- Event types defined in `server/crates/core/database/src/events/`
- Published to RabbitMQ exchange `events`
- Bonfire subscribes and broadcasts to clients
- Frontend `SyncWorker` listens and dispatches to state stores

---

*Architecture analysis: 2026-02-23*
