# Revolt.toml Configuration Reference

This document describes the full structure of `Revolt.toml`, the central configuration file for the Stoatchat (Revolt fork) backend services.

## Table of Contents

- [Config Loading & Merge Order](#config-loading--merge-order)
- [Config File Locations](#config-file-locations)
- [Top-Level Fields](#top-level-fields)
- [database](#database)
- [rabbit](#rabbit)
- [hosts](#hosts)
- [api](#api)
  - [api.registration](#apiregistration)
  - [api.smtp](#apismtp)
  - [api.security](#apisecurity)
  - [api.security.captcha](#apisecuritycaptcha)
  - [api.workers](#apiworkers)
  - [api.livekit](#apilivekit)
  - [api.livekit.nodes.\<name\>](#apilivekitnodesname)
  - [api.users](#apiusers)
- [pushd](#pushd)
  - [pushd.vapid](#pushdvapid)
  - [pushd.fcm](#pushdfcm)
  - [pushd.apn](#pushdapn)
- [files](#files)
  - [files.limit](#fileslimit)
  - [files.preview](#filespreview)
  - [files.s3](#filess3)
- [features](#features)
  - [features.advanced](#featuresadvanced)
  - [features.limits.global](#featureslimitsglobal)
  - [features.limits.new\_user / features.limits.default](#featureslimitsnew_user--featureslimitsdefault)
  - [features.limits.\<tier\>.file\_upload\_size\_limit](#featureslimitstierfile_upload_size_limit)
- [sentry](#sentry)

---

## Config Loading & Merge Order

Configuration sources are loaded in the following order. Each subsequent source overrides values from the previous one:

1. **Compiled-in defaults** — `server/crates/core/config/Revolt.toml` (embedded at build time via `include_str!`)
2. **Test overrides** (only when the `TEST_DB` environment variable is set):
   - `Revolt.test.toml` (compiled-in)
   - `Revolt.test-overrides.toml` (searched recursively upward from the working directory)
3. **Runtime config files** — searched recursively upward from the working directory:
   - `Revolt.toml`
   - `Revolt.overrides.toml`
   - `/Revolt.toml` (filesystem root, for Docker containers)

The resolved configuration is cached in memory for **30 seconds**.

An auto-detection rule sets `production = true` if `hosts.api` contains both `"https"` and `"revolt.chat"`.

## Config File Locations

| File | Purpose |
|------|---------|
| `server/crates/core/config/Revolt.toml` | Compiled-in defaults — the canonical source for all default values |
| `server/Revolt.toml` | Local development overrides |
| `config/Revolt.toml` | Docker Compose deployment overrides |
| `Revolt.overrides.toml` | User-local overrides (gitignored, for personal customization) |
| `server/crates/core/config/Revolt.test.toml` | Test overrides (applied when `TEST_DB` is set) |
| `Revolt.test-overrides.toml` | User-local test overrides (searched upward from cwd) |

---

## Top-Level Fields

```toml
production = false
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `production` | `bool` | `false` | Auto-set to `true` if `hosts.api` contains `"https"` and `"revolt.chat"` |

---

## `[database]`

Database connection strings.

```toml
[database]
mongodb = "mongodb://database"
redis = "redis://redis/"
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `mongodb` | `String` | `"mongodb://database"` | MongoDB connection URL |
| `redis` | `String` | `"redis://redis/"` | Redis connection URL. Also injected as the `REDIS_URI` env var if `REDIS_URL` is not already set. |

---

## `[rabbit]`

RabbitMQ connection settings.

```toml
[rabbit]
host = "rabbit"
port = 5672
username = "rabbituser"
password = "rabbitpass"
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `host` | `String` | `"rabbit"` | RabbitMQ hostname |
| `port` | `u16` | `5672` | RabbitMQ AMQP port |
| `username` | `String` | `"rabbituser"` | RabbitMQ username |
| `password` | `String` | `"rabbitpass"` | RabbitMQ password |

---

## `[hosts]`

Public-facing URLs for each service, used in API responses and client connections.

```toml
[hosts]
app = "http://local.revolt.chat"
api = "http://local.revolt.chat/api"
events = "ws://local.revolt.chat/ws"
autumn = "http://local.revolt.chat/autumn"
january = "http://local.revolt.chat/january"

[hosts.livekit]
worldwide = "ws://local.revolt.chat:14706"
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `app` | `String` | `"http://local.revolt.chat"` | Web frontend URL |
| `api` | `String` | `"http://local.revolt.chat/api"` | REST API (delta) URL |
| `events` | `String` | `"ws://local.revolt.chat/ws"` | WebSocket (bonfire) URL |
| `autumn` | `String` | `"http://local.revolt.chat/autumn"` | File server (autumn) URL |
| `january` | `String` | `"http://local.revolt.chat/january"` | Proxy server (january) URL |
| `livekit` | `Map<String, String>` | `{}` | Named LiveKit node public WebSocket URLs |

> **Note:** `voso_legacy` and `voso_legacy_ws` appear in some TOML files but are legacy fields not present in the deserialization struct. They are silently ignored.

### `[hosts.livekit]`

A dynamic map of named LiveKit nodes to their public WebSocket URLs. Each key should have a corresponding entry under `[api.livekit.nodes.<name>]`.

---

## `[api]`

API server configuration, containing sub-sections for registration, email, security, workers, LiveKit, and user settings.

### `[api.registration]`

```toml
[api.registration]
invite_only = false
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `invite_only` | `bool` | `false` | Whether registration requires an invite code |

### `[api.smtp]`

Email server configuration for account verification. A warning is logged at startup if `host` is empty.

```toml
[api.smtp]
host = ""
username = ""
password = ""
from_address = "noreply@example.com"
# reply_to = "noreply@example.com"
# port = 587
# use_tls = true
# use_starttls = false
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `host` | `String` | `""` | SMTP server hostname. Empty disables email verification. |
| `username` | `String` | `""` | SMTP username |
| `password` | `String` | `""` | SMTP password |
| `from_address` | `String` | `"noreply@example.com"` | Sender email address |
| `reply_to` | `String?` | — | Reply-to address (optional) |
| `port` | `i32?` | — | SMTP port (optional; commonly `587` or `25`) |
| `use_tls` | `bool?` | — | Enable TLS (optional) |
| `use_starttls` | `bool?` | — | Enable STARTTLS (optional) |

### `[api.security]`

Security-related API keys and service integrations.

```toml
[api.security]
authifier_shield_key = ""
voso_legacy_token = ""
trust_cloudflare = false
easypwned = ""
tenor_key = ""
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `authifier_shield_key` | `String` | `""` | Authifier Shield API key |
| `voso_legacy_token` | `String` | `""` | Legacy voice server management token |
| `trust_cloudflare` | `bool` | `false` | Whether services are behind Cloudflare (affects IP extraction) |
| `easypwned` | `String` | `""` | Endpoint URL for compromised password checking |
| `tenor_key` | `String` | `""` | Tenor API key for GIF search |

### `[api.security.captcha]`

hCaptcha configuration. A warning is logged at startup if `hcaptcha_key` is empty.

```toml
[api.security.captcha]
hcaptcha_key = ""
hcaptcha_sitekey = ""
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `hcaptcha_key` | `String` | `""` | hCaptcha secret key |
| `hcaptcha_sitekey` | `String` | `""` | hCaptcha site key |

### `[api.workers]`

```toml
[api.workers]
max_concurrent_connections = 50
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `max_concurrent_connections` | `usize` | `50` | Maximum concurrent connections to the proxy server |

### `[api.livekit]`

LiveKit voice/video server configuration.

```toml
[api.livekit]
call_ring_duration = 30
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `call_ring_duration` | `usize` | `30` | Seconds to ring devices when calling in DMs/groups |
| `nodes` | `Map<String, LiveKitNode>` | `{}` | Named LiveKit server node configurations |

### `[api.livekit.nodes.<name>]`

Each key defines a LiveKit node. The key name (e.g. `worldwide`) should match a corresponding entry in `[hosts.livekit]`.

```toml
[api.livekit.nodes.worldwide]
url = "http://livekit:7880"
lat = 0.0
lon = 0.0
key = "worldwide"
secret = "ZjCofRlfm6GGtjlifmNpCDkcQbEIIVC0"
private = false
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `url` | `String` | — | Internal LiveKit server URL |
| `lat` | `f64` | — | Latitude for geo-routing |
| `lon` | `f64` | — | Longitude for geo-routing |
| `key` | `String` | — | LiveKit API key |
| `secret` | `String` | — | LiveKit API secret |
| `private` | `bool` | `false` | Whether to hide this node from the public nodes list |

### `[api.users]`

```toml
[api.users]
# early_adopter_cutoff = 1234567890
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `early_adopter_cutoff` | `u64?` | — | Unix timestamp cutoff for "early adopter" badge eligibility (optional) |

---

## `[pushd]`

Push notification daemon configuration. The `production` flag controls queue routing key suffixes: `-prd` (production) or `-tst` (test).

```toml
[pushd]
production = true
mass_mention_chunk_size = 200
exchange = "revolt.notifications"
message_queue = "notifications.origin.message"
mass_mention_queue = "notifications.origin.mass_mention"
fr_accepted_queue = "notifications.ingest.fr_accepted"
fr_received_queue = "notifications.ingest.fr_received"
dm_call_queue = "notifications.ingest.dm_call"
generic_queue = "notifications.ingest.generic"
ack_queue = "notifications.process.ack"
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `production` | `bool` | `true` | Appends `-prd` or `-tst` to RabbitMQ routing keys |
| `exchange` | `String` | `"revolt.notifications"` | RabbitMQ exchange name |
| `mass_mention_chunk_size` | `usize` | `200` | Users processed per chunk when resolving @everyone/@role mentions |
| `message_queue` | `String` | `"notifications.origin.message"` | Queue for message notifications |
| `mass_mention_queue` | `String` | `"notifications.origin.mass_mention"` | Queue for role/everyone mention messages |
| `dm_call_queue` | `String` | `"notifications.ingest.dm_call"` | Queue for DM voice call notifications |
| `fr_accepted_queue` | `String` | `"notifications.ingest.fr_accepted"` | Queue for friend request accepted |
| `fr_received_queue` | `String` | `"notifications.ingest.fr_received"` | Queue for friend request received |
| `generic_queue` | `String` | `"notifications.ingest.generic"` | Queue for generic title+body notifications |
| `ack_queue` | `String` | `"notifications.process.ack"` | Queue for Apple badge count updates |

### `[pushd.vapid]`

Web Push (VAPID) configuration.

```toml
[pushd.vapid]
queue = "notifications.outbound.vapid"
private_key = "<base64-encoded EC private key>"
public_key = "<base64-encoded EC public key>"
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `queue` | `String` | `"notifications.outbound.vapid"` | Outbound queue name |
| `private_key` | `String` | *(dev key)* | VAPID private key (base64-encoded EC key) |
| `public_key` | `String` | *(dev key)* | VAPID public key (base64-encoded EC key) |

### `[pushd.fcm]`

Firebase Cloud Messaging service account credentials.

```toml
[pushd.fcm]
queue = "notifications.outbound.fcm"
key_type = ""
project_id = ""
private_key_id = ""
private_key = ""
client_email = ""
client_id = ""
auth_uri = ""
token_uri = ""
auth_provider_x509_cert_url = ""
client_x509_cert_url = ""
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `queue` | `String` | `"notifications.outbound.fcm"` | Outbound queue name |
| `key_type` | `String` | `""` | Service account key type |
| `project_id` | `String` | `""` | Firebase project ID |
| `private_key_id` | `String` | `""` | Private key ID |
| `private_key` | `String` | `""` | Private key PEM |
| `client_email` | `String` | `""` | Service account email |
| `client_id` | `String` | `""` | Client ID |
| `auth_uri` | `String` | `""` | Auth URI |
| `token_uri` | `String` | `""` | Token URI |
| `auth_provider_x509_cert_url` | `String` | `""` | Auth provider cert URL |
| `client_x509_cert_url` | `String` | `""` | Client cert URL |

### `[pushd.apn]`

Apple Push Notification service configuration.

```toml
[pushd.apn]
sandbox = false
queue = "notifications.outbound.apn"
pkcs8 = ""
key_id = ""
team_id = ""
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `queue` | `String` | `"notifications.outbound.apn"` | Outbound queue name |
| `sandbox` | `bool` | `false` | Use Apple sandbox environment |
| `pkcs8` | `String` | `""` | PKCS#8 private key |
| `key_id` | `String` | `""` | APNs key ID |
| `team_id` | `String` | `""` | Apple Developer team ID |

---

## `[files]`

File upload and processing configuration.

```toml
[files]
encryption_key = "qcuMA+ssxhMyKaNAKBGFfryfFtUH8NDlamQyDwGW6fU="
webp_quality = 80.0
blocked_mime_types = []
clamd_host = ""
scan_mime_types = [
    "application/vnd.microsoft.portable-executable",
    "application/vnd.android.package-archive",
    "application/zip",
]
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `encryption_key` | `String` | *(dev key)* | AES encryption key for stored files. Generate with `openssl rand -base64 32`. |
| `webp_quality` | `f32` | `80.0` | Quality for lossy WebP previews (`100` = lossless) |
| `blocked_mime_types` | `String[]` | `[]` | MIME types blocked from upload and serving |
| `clamd_host` | `String` | `""` | ClamAV daemon address (`hostname:port`) |
| `scan_mime_types` | `String[]` | *(see above)* | MIME types to virus-scan. Empty list scans all files. |

### `[files.limit]`

Constraints on uploaded file dimensions.

```toml
[files.limit]
min_file_size = 1
min_resolution = [1, 1]
max_mega_pixels = 40
max_pixel_side = 10_000
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `min_file_size` | `usize` | `1` | Minimum file size in bytes |
| `min_resolution` | `[usize; 2]` | `[1, 1]` | Minimum image resolution `[width, height]` |
| `max_mega_pixels` | `usize` | `40` | Maximum megapixels for images |
| `max_pixel_side` | `usize` | `10000` | Maximum pixel dimension on any side |

### `[files.preview]`

Maximum thumbnail preview resolutions `[width, height]` by upload category. This is a dynamic map — keys correspond to upload tag names.

```toml
[files.preview]
attachments = [1280, 1280]
avatars = [128, 128]
backgrounds = [1280, 720]
icons = [128, 128]
banners = [480, 480]
emojis = [128, 128]
```

| Key | Default | Description |
|-----|---------|-------------|
| `attachments` | `[1280, 1280]` | Message attachments |
| `avatars` | `[128, 128]` | User/bot avatars |
| `backgrounds` | `[1280, 720]` | Profile backgrounds |
| `icons` | `[128, 128]` | Server/channel icons |
| `banners` | `[480, 480]` | Server banners |
| `emojis` | `[128, 128]` | Custom emojis |

### `[files.s3]`

S3-compatible object storage configuration (defaults configured for MinIO).

```toml
[files.s3]
endpoint = "http://minio:9000"
path_style_buckets = false
region = "minio"
access_key_id = "minioautumn"
secret_access_key = "minioautumn"
default_bucket = "revolt-uploads"
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `endpoint` | `String` | `"http://minio:9000"` | S3 endpoint URL |
| `path_style_buckets` | `bool` | `false` | Use path-style bucket addressing (set `true` for Backblaze B2) |
| `region` | `String` | `"minio"` | S3 region name |
| `access_key_id` | `String` | `"minioautumn"` | S3 access key ID |
| `secret_access_key` | `String` | `"minioautumn"` | S3 secret access key |
| `default_bucket` | `String` | `"revolt-uploads"` | Default upload bucket name |

---

## `[features]`

Feature flags and rate limits.

```toml
[features]
webhooks_enabled = false
mass_mentions_send_notifications = true
mass_mentions_enabled = true
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `webhooks_enabled` | `bool` | `false` | Enable webhook support |
| `mass_mentions_send_notifications` | `bool` | `true` | Send push notifications for @everyone/@role mentions |
| `mass_mentions_enabled` | `bool` | `true` | Allow @everyone/@role mentions at all |

### `[features.advanced]`

```toml
[features.advanced]
process_message_delay_limit = 5
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `process_message_delay_limit` | `u16` | `5` | Max messages the RabbitMQ provider delays before forcing channel processing |

### `[features.limits.global]`

Server-wide limits that apply to all users regardless of tier.

```toml
[features.limits.global]
group_size = 100
message_embeds = 5
message_replies = 5
message_reactions = 20
server_emoji = 100
server_roles = 200
server_channels = 200
new_user_hours = 72
body_limit_size = 20_000_000
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `group_size` | `usize` | `100` | Maximum group DM participants |
| `message_embeds` | `usize` | `5` | Max embeds per message |
| `message_replies` | `usize` | `5` | Max replies per message |
| `message_reactions` | `usize` | `20` | Max unique reactions per message |
| `server_emoji` | `usize` | `100` | Max custom emoji per server |
| `server_roles` | `usize` | `200` | Max roles per server |
| `server_channels` | `usize` | `200` | Max channels per server |
| `new_user_hours` | `usize` | `72` | Hours since account creation to be considered a "new user" |
| `body_limit_size` | `usize` | `20000000` | Max HTTP body size for uploads in bytes |

### `[features.limits.new_user]` / `[features.limits.default]`

Per-user limits in two built-in tiers: **new_user** (accounts younger than `new_user_hours`) and **default** (all other users). Additional custom tiers can be defined by adding extra keys under `[features.limits]` — they are captured via a flattened `HashMap`.

| Field | Type | new_user | default | Description |
|-------|------|----------|---------|-------------|
| `outgoing_friend_requests` | `usize` | `5` | `10` | Max pending outgoing friend requests |
| `bots` | `usize` | `2` | `5` | Max bots owned |
| `message_length` | `usize` | `2000` | `2000` | Max message character length |
| `message_attachments` | `usize` | `5` | `5` | Max attachments per message |
| `servers` | `usize` | `50` | `100` | Max servers joined or owned |
| `voice_quality` | `u32` | `16000` | `16000` | Max audio frequency in Hz |
| `video` | `bool` | `true` | `true` | Whether video in voice calls is allowed |
| `video_resolution` | `[u32; 2]` | `[1080, 720]` | `[1080, 720]` | Max video resolution `[width, height]` |
| `video_aspect_ratio` | `[f32; 2]` | `[0.3, 2.5]` | `[0.3, 2.5]` | Allowed aspect ratio range `[min, max]` |

### `[features.limits.<tier>.file_upload_size_limit]`

Maximum upload size in bytes per file category. Applies within each tier.

| Key | Default (both tiers) | Description |
|-----|----------------------|-------------|
| `attachments` | `20000000` (20 MB) | Message attachments |
| `avatars` | `4000000` (4 MB) | User avatars |
| `backgrounds` | `6000000` (6 MB) | Profile backgrounds |
| `icons` | `2500000` (2.5 MB) | Server/channel icons |
| `banners` | `6000000` (6 MB) | Server banners |
| `emojis` | `500000` (500 KB) | Custom emojis |

---

## `[sentry]`

Sentry DSN strings for error reporting per service. Leave a field empty to disable reporting for that service.

```toml
[sentry]
api = ""
events = ""
voice_ingress = ""
files = ""
proxy = ""
pushd = ""
crond = ""
gifbox = ""
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `api` | `String` | `""` | Sentry DSN for delta (REST API) |
| `events` | `String` | `""` | Sentry DSN for bonfire (WebSocket) |
| `voice_ingress` | `String` | `""` | Sentry DSN for voice ingress daemon |
| `files` | `String` | `""` | Sentry DSN for autumn (file server) |
| `proxy` | `String` | `""` | Sentry DSN for january (proxy) |
| `pushd` | `String` | `""` | Sentry DSN for push notification daemon |
| `crond` | `String` | `""` | Sentry DSN for cron daemon |
| `gifbox` | `String` | `""` | Sentry DSN for GIF proxy |
