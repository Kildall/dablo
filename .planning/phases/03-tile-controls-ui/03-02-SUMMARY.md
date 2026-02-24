---
phase: 03-tile-controls-ui
plan: 02
subsystem: ui
tags: [solidjs, pandacss, livekit, voice, screenshare, slider, mdui, hover-overlay, accessibility]

# Dependency graph
requires:
  - phase: 03-tile-controls-ui/03-01
    provides: ScreenShareAudioControls component with volume slider, mute toggle, SliderWrapper, speakerIcon helper

provides:
  - ScreenShareAudioControls integrated into ScreenshareTile hover overlay with JS-managed visibility
  - overlayVisible signal with 200ms hide delay, drag persistence via global pointerup listener
  - keyboard accessibility via onFocusIn/onFocusOut on tile div
  - column-flex overlay layout stacking username row above controls row at bottom edge
  - pointer-events: none when overlay hidden to prevent click interception

affects: []

# Tech tracking
tech-stack:
  added: []
  patterns:
    - JS-managed overlay visibility via createSignal + scheduleHide/cancelHide functions
    - Global pointerup listener pattern for drag persistence across tile boundaries
    - Inline style override for flex-direction/justify-content/pointer-events on shared Overlay component
    - onFocusIn/onFocusOut (SolidJS focus bubbling equivalents) for keyboard-accessible overlay

key-files:
  created: []
  modified:
    - web/packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActiveRoom.tsx

key-decisions:
  - "JS signal overlay visibility (not CSS showOnHover) enables drag persistence and focus-within behaviors that CSS :hover cannot express"
  - "Global pointerup listener registered on drag start captures mouse-up outside tile boundary without relying on mouse-enter on tile div"
  - "pointer-events: none when overlay hidden prevents invisible overlay from intercepting clicks on tile video"
  - "onFocusIn/onFocusOut used (not onFocus/onBlur) because they bubble from child controls up to the tile div"
  - "Inline style for flex-direction on Overlay rather than new variant — avoids changing Overlay defaults that UserTile depends on"

patterns-established:
  - "Drag persistence pattern: global document pointerup listener registered on drag start, self-removing on fire"
  - "JS-managed overlay pattern: createSignal + 200ms timer + drag guard replaces CSS :hover for complex hover behaviors"

requirements-completed: [TCTRL-05, TCTRL-06]

# Metrics
duration: ~1min
completed: 2026-02-24
---

# Phase 3 Plan 02: Tile Controls UI Summary

**ScreenShareAudioControls wired into ScreenshareTile's hover overlay with JS-managed visibility: 200ms hide delay, drag persistence via global pointerup listener, keyboard accessibility via focus bubbling, and column-flex layout stacking username above controls at tile bottom edge**

## Performance

- **Duration:** ~1 min
- **Started:** 2026-02-24T05:06:02Z
- **Completed:** 2026-02-24T05:07:20Z
- **Tasks:** 1 of 2 (1 auto + 1 human-verify checkpoint)
- **Files modified:** 1

## Accomplishments

- Integrated `ScreenShareAudioControls` into `ScreenshareTile`'s overlay, passing `participant.identity` as `userId`
- Replaced CSS `showOnHover` approach with JS signal (`overlayVisible`) — enables 200ms delay, drag persistence, and focus-within behaviors
- Added `onMouseEnter`/`onMouseLeave`/`onFocusIn`/`onFocusOut` on the tile div for complete hover and keyboard visibility management
- Implemented drag persistence: `onDragStart`/`onDragEnd` callbacks wired to a global `pointerup` listener that catches mouse-up outside the tile
- Removed old `isMuted` + `no_sound` icon from overlay — replaced by `ScreenShareAudioControls` speaker icon (TCTRL-03 already satisfied by Plan 01)
- Overlay uses `pointer-events: none` when hidden to prevent invisible overlay intercepting tile clicks
- `UserTile` overlay behavior unchanged — still uses CSS `showOnHover` variant

## Task Commits

Each task was committed atomically:

1. **Task 1: Integrate ScreenShareAudioControls into ScreenshareTile overlay with JS-managed visibility and keyboard accessibility** - `727f933` (feat)

**Plan metadata:** TBD (docs: complete plan)

## Files Created/Modified

- `web/packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActiveRoom.tsx` - Updated `ScreenshareTile` with JS overlay visibility signals/handlers; updated `ScreenShareAudioControls` with `onDragStart`/`onDragEnd` props and global pointerup listener

## Decisions Made

- JS signal approach over CSS-only: CSS `:hover` cannot express 200ms delay, drag persistence across tile boundary, or focus-within — JS signals required for all three TCTRL-05/06 behaviors
- Global `pointerup` listener (not `onPointerUp` on SliderWrapper): mouse-up can happen outside the tile after dragging past its edge; only a global listener catches that case
- `pointer-events: none` when overlay hidden: essential to prevent invisible overlay div from blocking clicks on the underlying video tile
- `onFocusIn`/`onFocusOut` not `onFocus`/`onBlur`: SolidJS `onFocusIn`/`onFocusOut` bubble from children (like DOM `focusin`/`focusout`), enabling the tile to observe any child receiving or losing focus
- Inline style for `flex-direction: column` on Overlay: preserves `UserTile`'s `Overlay` which already works correctly with default `row` direction; no shared variant change needed

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None - TypeScript compilation passed cleanly on first attempt.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- All three phases complete: Phase 1 (Voice store), Phase 2 (RoomAudioManager wiring), Phase 3 (UI tile controls)
- The complete screen share per-user volume control feature is implemented end-to-end
- Human verification (Task 2 checkpoint) required to confirm all 10 UX behaviors work correctly in a live call

## Self-Check: PASSED

- `web/packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActiveRoom.tsx` — FOUND
- `.planning/phases/03-tile-controls-ui/03-02-SUMMARY.md` — FOUND
- Commit `727f933` — FOUND

---
*Phase: 03-tile-controls-ui*
*Completed: 2026-02-24*
