# Requirements: Screen Share Audio Controls

**Defined:** 2026-02-23
**Core Value:** Each participant can control the volume of every screen share independently, so one loud screen share doesn't force them to choose between hearing everything or nothing.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Audio State

- [x] **ASTATE-01**: Screen share volume stored per track SID, independent from mic volume
- [x] **ASTATE-02**: RoomAudioManager applies per-stream volume to ScreenShareAudio tracks (falls back to per-user volume for mic tracks)
- [x] **ASTATE-03**: Stale track SID entries cleaned up on track disconnect/call end

### Tile Controls

- [x] **TCTRL-01**: Volume slider (0-200%) appears on screen share tile hover overlay, bottom edge
- [x] **TCTRL-02**: Mute toggle button appears on screen share tile hover overlay
- [x] **TCTRL-03**: Speaker icon visually reflects current volume level (muted/low/medium/high)
- [x] **TCTRL-04**: Slider/mute interactions don't trigger tile focus mode (stopPropagation)
- [x] **TCTRL-05**: Controls use Discord-style dark overlay styling
- [x] **TCTRL-06**: Controls accessible via keyboard (focus-within reveals overlay)

## v2 Requirements

### Enhanced Controls

- **ECTRL-01**: Controls available in theater/focused view
- **ECTRL-02**: Keyboard shortcuts for screen share volume adjustment

## Out of Scope

| Feature | Reason |
|---------|--------|
| Per-user mic volume changes | Existing context menu controls are sufficient |
| Volume persistence across sessions | Track SIDs are ephemeral; per-session only |
| Global screen share volume master slider | Defeats the purpose of per-stream control |
| Context menu access to screen share volume | Inline hover controls are strictly better discoverability |
| Screen share volume affecting sharer's own output | Different technical problem (loopback/echo); out of scope |
| Backend changes | Purely a frontend feature |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| ASTATE-01 | Phase 1 | Complete |
| ASTATE-02 | Phase 2 | Complete |
| ASTATE-03 | Phase 1 | Complete |
| TCTRL-01 | Phase 3 | Complete |
| TCTRL-02 | Phase 3 | Complete |
| TCTRL-03 | Phase 3 | Complete |
| TCTRL-04 | Phase 3 | Complete |
| TCTRL-05 | Phase 3 | Complete |
| TCTRL-06 | Phase 3 | Complete |

**Coverage:**
- v1 requirements: 9 total
- Mapped to phases: 9
- Unmapped: 0

---
*Requirements defined: 2026-02-23*
*Last updated: 2026-02-23 after roadmap creation*
