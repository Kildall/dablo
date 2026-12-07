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

## Layout

Upstream splits Stoat across [separate repos](https://github.com/stoatchat/.github/blob/main/profile/README.md). This repo holds them as one tree. `server/`, `web/`, `desktop/` and `livekit/` are upstream at the versions pinned in `scripts/refresh/pins.env`, with dablo's own features added on top as small named commits.

| Directory | What |
|-----------|------|
| `server/` | [stoatchat/stoatchat](https://github.com/stoatchat/stoatchat), plus dablo's server changes |
| `web/` | [stoatchat/for-web](https://github.com/stoatchat/for-web), plus dablo's web changes |
| `desktop/` | [stoatchat/for-desktop](https://github.com/stoatchat/for-desktop), plus dablo's desktop changes |
| `livekit/` | [stoatchat/livekit-server](https://github.com/stoatchat/livekit-server), unmodified |
| `android/`, `ios/` | Old imports of for-android and for-ios; not updated, not built |
| `docker/` | The server and web image builds (`docker/README.md`) |
| `brand/` | Build-time brand layer that renames and restyles a copy of `web/` (`brand/README.md`) |
| `docker-compose.yml`, `config/`, `.env.example` | A self-host of this tree (see below) |
| `teststack/` | The test deployment the changes are verified on, with its browser and desktop scenarios |
| `scripts/`, `tests/` | Upstream pins and the lists of files dablo changes, CI helpers, backup scripts, and their tests |
| `docs/superpowers/` | Design and plans of the upstream refresh |

## What dablo adds to upstream

- **Registration invites:** sign-up needs an invite code; codes are managed from an Instance Admin page in the web client, an `/admin/invites` API, or a command line tool in the API container.
- **Voice and video:** reconnecting after a network drop, screen share quality options that can change mid-share, a split view for chat next to a call, a grid that fits every participant, noise suppression served from the instance itself.
- **Friends:** Add Friend with a live preview of the user, friend request notifications, `/friends` as the home page, Invite to Server from the user menu.
- **Own name and look:** the web client and desktop app say Dablo, with their own mark, colours and typeface. The web changes are applied at image build time by `brand/`; `web/` stays upstream. The emails a non-production instance sends (the whitelabel templates) no longer name Stoat.
- **Desktop:** a server selector (several servers, auto-connect, switching from the tray), a screen share picker, a badge count.

## Getting started

Images are built by CI and published as `ghcr.io/kildall/dablo-*:sha-<full commit sha>`. The compose file pulls them; it does not build.

```bash
cp .env.example .env     # set DABLO_TAG and DABLO_LIVEKIT_TAG; there is no default tag
docker compose up -d
docker compose exec api ./revolt-delta admin invite create
```

Open `https://localhost` and register with the invite code. `localhost` gets a certificate from Caddy's own authority, which the browser will ask you to accept.

To serve it under a real host name, set `DABLO_HOST` and `LIVEKIT_NODE_IP` in `.env` and replace `localhost` in `config/Revolt.toml`. Ports 80, 443, 7881/tcp and 50000-50100/udp must reach the machine.

> **Before anyone else can reach it:** `config/Revolt.toml`, `config/livekit.yml` and `docker-compose.yml` ship with development-only secrets (the LiveKit secret, the RabbitMQ and MinIO passwords, the default file encryption key). Change them first; the comments at the top of `config/Revolt.toml` list them.

The root compose file has not been run as it stands. The tested reference is `teststack/` (`teststack/compose.yaml`, `teststack/Revolt.toml.tmpl`, `teststack/Caddyfile`), which the root files are modelled on. Push notifications, GIF search and mail are not set up in either.

## Status

This is actively developed by one person as a learning project. Things will break. PRs are welcome but I might take a while to review them, or I might merge them immediately without reading them. It's a coin flip.

## License

AGPL-3.0, same as upstream. See the respective component directories for details.
