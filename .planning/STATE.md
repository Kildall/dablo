# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-23)

**Core value:** Each participant can control the volume of every screen share independently, so one loud screen share doesn't force them to choose between hearing everything or nothing.
**Current focus:** Phase 3 — Tile Controls UI

## Current Position

Phase: 3 of 3 (Tile Controls UI)
Plan: 2 of 2 in current phase
Status: Phase 3 complete — awaiting human verification (Task 2 checkpoint)
Last activity: 2026-02-24 — Plan 03-02 executed (Task 1 complete, checkpoint Task 2 pending)

Progress: [##############################] 100%

## Performance Metrics

**Velocity:**
- Total plans completed: 2
- Average duration: 7.5 min
- Total execution time: 15 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-audio-state-model | 1 | 3 min | 3 min |
| 02-audio-application | 1 | 12 min | 12 min |
| 03-tile-controls-ui | 2 | 2 min | 1 min |

**Recent Trend:**
- Last 5 plans: 3 min, 12 min, 1 min, 1 min
- Trend: —

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- State keying: Use `publication.trackSid` (not participant identity) — one user can share two windows simultaneously; identity-keyed state would merge them
- Mute implementation: Use `volume = 0` not `muted={true}` — `setEnabled(false)` stops RTP server-side and causes audible gaps on re-enable
- Controls placement: Inline tile hover overlay only (not context menu) — direct manipulation is more discoverable for screen shares
- Persistence: Per-session only (no localStorage) — track SIDs are ephemeral and meaningless across calls
- Voice store keying: Per-user (not per-SID) — one screen share per user at a time; eliminates stale SID accumulation (ASTATE-03 by design)
- Nullish coalescing (??) not logical OR (||) for volume defaults — prevents incorrectly returning 1.0 when stored volume is 0
- MAX_SCREEN_SHARE_VOLUME = 2.0 — 200% ceiling consistent with Discord screen share audio amplification
- [Phase 02-audio-application]: Screen share tracks always receive muted={false}; silence implemented via volume=0 to prevent RTP stream gaps on re-enable
- [Phase 02-audio-application]: Volume formula for screen share: outputVolume * getScreenShareVolume(userId); for mic: outputVolume * getUserVolume(userId) — two independent paths
- [Phase 03-tile-controls-ui]: Slider range 0-2 (0-200%) matching MAX_SCREEN_SHARE_VOLUME = 2.0 from Phase 1
- [Phase 03-tile-controls-ui]: stopPropagation on wrapper div with onClick+onPointerDown prevents tile focus/zoom from ScreenShareAudioControls interactions
- [Phase 03-tile-controls-ui Plan 02]: JS signal overlay visibility (not CSS showOnHover) — required for 200ms delay, drag persistence, and focus-within behaviors
- [Phase 03-tile-controls-ui Plan 02]: Global pointerup listener pattern for drag persistence — catches mouse-up outside tile boundary during slider drag
- [Phase 03-tile-controls-ui Plan 02]: onFocusIn/onFocusOut (not onFocus/onBlur) on tile div — bubbles from child controls for keyboard-accessible overlay

### Pending Todos

None yet.

### Blockers/Concerns

None — previously noted blockers resolved:
- Slider range: Decided 0-2 (200%) in Phase 3 Plan 01 (matches MAX_SCREEN_SHARE_VOLUME = 2.0)
- Accessibility on touch devices: Not implemented (out of scope for this feature set; tile hover overlay targets pointer devices)

## Session Continuity

Last session: 2026-02-24
Stopped at: Checkpoint Task 2 in 03-tile-controls-ui/03-02-PLAN.md (human verification required)
Resume file: None
