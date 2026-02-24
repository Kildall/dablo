# Roadmap: Screen Share Audio Controls

## Overview

This milestone adds independent per-stream volume and mute controls to screen share tiles in Stoatchat's voice call UI. The work follows a strict bottom-up dependency chain: session-scoped state signals must exist before `RoomAudioManager` can read them, and audio application must be wired before tile controls can be verified end-to-end. All three phases are independently testable, and no backend changes or new dependencies are required.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Audio State Model** - Add per-track-SID volume/mute signals to the Voice class (completed 2026-02-24)
- [x] **Phase 2: Audio Application** - Wire per-stream state into RoomAudioManager's volume formula (completed 2026-02-24)
- [x] **Phase 3: Tile Controls UI** - Render volume slider and mute toggle on the screen share tile hover overlay (completed 2026-02-24)

## Phase Details

### Phase 1: Audio State Model
**Goal**: Per-user screen share volume and mute state exists in the Voice store, persisted via localforage, with get/set/reset methods and clamping
**Depends on**: Nothing (first phase)
**Requirements**: ASTATE-01, ASTATE-03
**Success Criteria** (what must be TRUE):
  1. The Voice class exposes `getScreenShareVolume(userId)` returning 1.0 by default and `setScreenShareVolume(userId, vol)` clamped to [0, 2.0]
  2. The Voice class exposes `getScreenShareMuted(userId)` returning false by default and `setScreenShareMuted(userId, muted)` storing the boolean
  3. Screen share volume/mute state is independent from mic volume/mute (separate fields: `screenShareVolumes`/`screenShareMutes`)
  4. State persists across page reloads via localforage (clean() validates and clamps on hydration); ASTATE-03 is satisfied by per-user keying (no SID entries to become stale)
**Plans**: 1 plan

Plans:
- [ ] 01-01-PLAN.md — Add screenShareVolumes/screenShareMutes fields, get/set/reset methods, and clean() validation to Voice store

### Phase 2: Audio Application
**Goal**: RoomAudioManager applies per-stream volume and mute state to ScreenShareAudio tracks, with screen share volume independent from per-user volume
**Depends on**: Phase 1
**Requirements**: ASTATE-02
**Success Criteria** (what must be TRUE):
  1. A screen share track with `setScreenShareVolume(userId, 0.5)` plays at half its normal volume without changing any other audio source
  2. A screen share track with `setScreenShareMuted(userId, true)` is silenced while the participant's microphone continues playing at normal volume
  3. Screen share volume is independent from per-user volume (formula: outputVolume * screenShareVolume); mic tracks use outputVolume * userVolume. Deafen (outputVolume=0) silences both paths
  4. Microphone audio tracks are unaffected by the new screen share volume path
**Plans**: 1 plan

Plans:
- [ ] 02-01-PLAN.md — Add source-type branching in RoomAudioManager for screen share volume/mute with live-call verification

### Phase 3: Tile Controls UI
**Goal**: Each screen share tile shows an interactive volume slider and mute toggle on hover, reflecting and controlling that stream's independent audio state
**Depends on**: Phase 2
**Requirements**: TCTRL-01, TCTRL-02, TCTRL-03, TCTRL-04, TCTRL-05, TCTRL-06
**Success Criteria** (what must be TRUE):
  1. Hovering a screen share tile (or focusing it via keyboard) reveals a volume slider and mute toggle at the bottom edge without zooming or focusing the tile
  2. Dragging the volume slider changes only that stream's volume; other screen shares and microphones are unaffected
  3. Clicking the mute toggle silences that stream; the speaker icon changes to reflect the muted state (and changes again when unmuted)
  4. Pressing Tab reaches the slider and mute button; the overlay stays visible while any control inside it has focus
  5. The controls use a dark overlay style consistent with the existing tile hover overlay
**Plans**: 2 plans

Plans:
- [ ] 03-01-PLAN.md — Create ScreenShareAudioControls component (volume slider, mute toggle, three-state speaker icon, double-click reset, stopPropagation guards)
- [ ] 03-02-PLAN.md — Integrate ScreenShareAudioControls into ScreenshareTile overlay with JS-managed visibility, hover delay, drag persistence, and keyboard accessibility

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Audio State Model | 1/1 | Complete    | 2026-02-24 |
| 2. Audio Application | 1/1 | Complete   | 2026-02-24 |
| 3. Tile Controls UI | 2/2 | Complete   | 2026-02-24 |
