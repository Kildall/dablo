# Screen Share Audio Controls

## What This Is

Per-stream audio controls for screen shares in Stoatchat's voice calls. Viewers can independently adjust volume and mute each screen share's audio directly from the screen share tile, similar to Discord's implementation. This is a frontend-only feature enhancing the existing LiveKit-based voice/video system.

## Core Value

Each participant can control the volume of every screen share independently, so one loud screen share doesn't force them to choose between hearing everything or nothing.

## Requirements

### Validated

- ✓ Voice/video calls via LiveKit integration — existing
- ✓ Screen sharing with optional system audio capture — existing
- ✓ Per-user volume control (0-300%) via context menu — existing
- ✓ Per-user mute toggle via context menu — existing
- ✓ Screen share tiles rendered in call card with hover overlay — existing
- ✓ RoomAudioManager handles all audio track subscriptions — existing
- ✓ Voice state store manages per-user volume/mute settings — existing

### Active

- [ ] Independent volume slider on screen share tiles (on hover, bottom edge)
- [ ] Mute toggle on screen share tiles (on hover, bottom edge)
- [ ] Per-stream controls when a user has multiple screen shares
- [ ] Discord-style visual design (horizontal slider, speaker icon, dark overlay)
- [ ] Screen share audio decoupled from mic audio in volume management
- [ ] Per-session volume (resets when call ends)

### Out of Scope

- Per-user mic volume changes — existing context menu controls are sufficient
- Volume persistence across sessions — per-session only for now
- Keyboard shortcuts for screen share volume — not needed for v1
- Volume controls in focused/theater view — tile controls only for now
- Backend changes — this is purely a frontend feature

## Context

The Stoatchat web frontend already has a mature voice/video system built on LiveKit. The `RoomAudioManager` component (`web/packages/client/components/rtc/components/RoomAudioManager.tsx`) already subscribes to `Track.Source.ScreenShareAudio` tracks and applies per-user volume via the Voice state store. However, screen share audio currently shares the same volume/mute state as the participant's microphone — there's no way to adjust them independently.

The screen share tile (`ScreenshareTile` in `VoiceCallCardActiveRoom.tsx`) already has a hover overlay showing the username and a mute indicator icon, but no interactive controls.

Key files:
- `web/packages/client/components/state/stores/Voice.ts` — Volume/mute state management
- `web/packages/client/components/rtc/components/RoomAudioManager.tsx` — Audio track subscription and volume application
- `web/packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActiveRoom.tsx` — Screen share tile rendering
- `web/packages/client/components/app/menus/UserContextMenu.tsx` — Existing per-user volume slider reference

## Constraints

- **Tech stack**: SolidJS + PandaCSS + LiveKit client — must use existing patterns
- **Reactivity**: Must not destructure reactive props (SolidJS convention)
- **State isolation**: Screen share volume state must be separate from user mic volume state
- **Track identification**: Must identify individual screen share tracks, not just by user ID

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Controls on tile only (not context menu) | Direct manipulation is more intuitive for screen shares | — Pending |
| On-hover visibility | Keeps tile clean when not interacting | — Pending |
| Discord-style visual design | Familiar pattern, proven UX | — Pending |
| Per-session only (no persistence) | Simpler implementation, volume preferences are contextual | — Pending |
| Independent per-stream controls | Users sharing multiple screens need individual control | — Pending |

---
*Last updated: 2026-02-23 after initialization*
