# Dablo

A personal fork of [Stoatchat](https://github.com/stoatchat/stoatchat). I don't really know what the fuck I'm doing, but it works (mostly).

If you're here expecting production-grade software with a well-organized codebase and proper documentation - lower your expectations. This is me learning by breaking things and occasionally fixing them.

## AI disclosure

The vast majority of code in this fork was written by AI (Claude Code). My workflow is: I describe what I want, Claude writes it, I review it, and then I ship it. Sometimes I skip the review part.

What this means in practice:

- **Code quality is inconsistent.** Some of it is solid, some of it is the kind of thing that would get rejected in a real code review. There's no guarantee that any given piece follows best practices or is even the right approach.
- **There may be subtle bugs.** AI-generated code can look correct while being wrong in ways that aren't immediately obvious. Edge cases, race conditions, and security oversights are all possible.
- **Don't treat this as reference material.** If you're looking at this codebase to learn how to do something, check against the [upstream Stoatchat repos](https://github.com/stoatchat) or other established sources first.
- **None of this is upstream-quality.** The changes here are not suitable for contribution to the real Stoatchat project without significant review and rework. This is a playground, not a production codebase.

## What's different from upstream Stoatchat?

Stoatchat splits everything across [separate repos](https://github.com/stoatchat/.github/blob/main/profile/README.md) (backend, for-web, for-desktop, for-android, for-ios, javascript-client-sdk, etc). This fork smashes them all into a single monorepo because managing multiple repos sounded like a pain.

### Monorepo structure

| Directory | Upstream equivalent |
|-----------|-------------------|
| `server/` | [stoatchat/stoatchat](https://github.com/stoatchat/stoatchat) |
| `web/` | [stoatchat/for-web](https://github.com/stoatchat/for-web) (includes the JS SDK) |
| `desktop/` | [stoatchat/for-desktop](https://github.com/stoatchat/for-desktop) |
| `android/` | [stoatchat/for-android](https://github.com/stoatchat/for-android) |
| `ios/` | [stoatchat/for-ios](https://github.com/stoatchat/for-ios) |
| `livekit/` | [stoatchat/livekit-server](https://github.com/stoatchat/livekit-server) |

### Desktop - server selector

The upstream desktop app is a thin Electron wrapper. This fork adds a full server selector:

- Multi-server management with add/edit/delete and validation
- Auto-connect on startup with reachability checks
- Quick-reconnect to last used server
- Keyboard navigation, custom titlebar, tray menu switching

### Voice & video

Upstream has basic LiveKit integration. This fork goes further:

- Screen sharing with live quality presets (resolution + framerate selectors)
- RNNoise noise suppression (`@sapphi-red/web-noise-suppressor`)
- Connection quality indicator
- Auto-reconnect with lifecycle events and 6h token TTL
- Fit-all participant grid with compact mode
- Draggable split-panel for simultaneous text + voice

### Friends system

- Redesigned Add Friend modal with split username/discriminator and live user preview
- Group DM selection mode with floating action bar
- Friend event toast notifications and desktop badge count
- `/friends` as default home route

### Instance administration

Upstream has no invite-gated registration or admin CLI. This fork adds:

- Registration invite system (create, list, revoke via API)
- Admin CLI (promote/demote users, manage invites)
- Admin settings page in the web UI

### Other changes

- Notification sound system wired to LiveKit events
- User-friendly auth error messages
- Removed the legacy Revite web client and all references to it
- Removed the old admin panel from context menus
- Docker builds use cargo-chef + sccache + buildx bake

## Getting started

```bash
cp .env.example .env
docker compose up -d
```

Web: `http://localhost:14701` - API: `http://localhost:14702`

> **If you're deploying this for real:** The config files (`config/Revolt.toml`, `server/Revolt.toml`, `config/livekit.yml`) ship with development-only secrets - a LiveKit shared secret and a VAPID push notification key. These are fine for local Docker but **must be rotated before any production or public-facing deployment**. Generate your own and set them via environment variables or override files.

## Status

This is actively developed by one person as a learning project. Things will break. PRs are welcome but I might take a while to review them, or I might merge them immediately without reading them. It's a coin flip.

## License

AGPL-3.0, same as upstream. See the respective component directories for details.
