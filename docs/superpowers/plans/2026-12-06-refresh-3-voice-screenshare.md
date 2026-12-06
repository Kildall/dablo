# Refresh 3: Voice and Screen Share (web + SDK patches) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-add dablo's voice and screen-share keepers on pristine upstream web 0.18.3 (reconnect, SDK hook fixes, adaptive stream, shared boost context, self-hosted RNNoise, sounds on the chosen output, split view, fit-all grid, on-tile controls, extra quality tiers with a live quality change) and prove them with unit tests in CI and scripted calls on the Pi, including a real network cut with the 10-second voice token.

**Architecture:** Every change is a small named commit inside `web/` that prefers new files (pure, unit-testable modules plus thin components) over edits to upstream files; the upstream files edited are listed per task. The voice engine (`rtc/state.tsx`) and the vendored `solid-livekit-components` subtree change first; the call UI builds on upstream's floating call card (`VoiceCallCard.tsx`) by giving its mount a split pane to fill. The Pi harness gains a second, network-cuttable browser host (`e2e-peer`, iptables via `NET_ADMIN`) driven remotely from the existing runner.

**Tech Stack:** SolidJS, LiveKit client 2.22.3 (upstream's patched version), `livekit-rnnoise-processor` 3.0.2, Lingui (`@lingui/solid/macro`), PandaCSS, Vitest (CI only), Playwright 1.65.2 (Pi), Docker Compose, iptables, bats.

**Spec:** `docs/superpowers/specs/2026-12-05-upstream-refresh-design.md` (rows "Call UI (web)", "Screen share (web + desktop)" web parts, "Voice engine", "Additions after plan 1 started"); owner decisions W3, W10, W11 and carry items W5, W8, W9 in `docs/superpowers/specs/2026-12-05-unlisted-changes.md`; roadmap `docs/superpowers/plans/2026-12-05-upstream-refresh-roadmap.md` ("Carried forward … Plan 3").

## Global Constraints

- Nothing is pushed as `ghcr.io/kildall/dablo-*:latest`. Never push to `main`. Never run the `Desktop` workflow.
- The live stack (Colima VM, `/opt/compose/dablo`, `/opt/stacks/dablo`) is not touched by this plan.
- Pi: read `~/docker/pi/CLAUDE.md` before any command on `dietpi@10.0.10.4`. The Pi host cannot reach its own macvlan IPs: check macvlan services from the Mac or a sibling container. Pin `ipv4_address` and `mac_address` (`02:42:0a:00:0a:<last octet hex>`) on every macvlan service. No host-published ports. `scp` is broken on the Pi: use rsync or an ssh pipe.
- No secret goes into git or logs. The test stack must not be able to contact real users (no pushd, tunnel, SMTP, Sentry).
- Inside `web/` change nothing except as the named dablo commits below; never bump version files or release-please manifests; prefer new files over edits; one feature per commit so each survives a future `git subtree merge` and can be dropped alone.
- SolidJS: never destructure reactive props, use `splitProps`. Icons via `Symbol`; strings via `@lingui/solid/macro` (`t` from `useLingui()`, `<Trans>`).
- i18n catalogs: never hand-edit or commit `packages/client/components/i18n/catalogs/**`, never run `lingui extract` for a commit. Upstream's `web/Dockerfile` runs `lingui extract` then `lingui compile` before `vite build`, so new source strings reach the image; CI's `build:deps` only compiles the committed catalogs (new strings fall back to the source text).
- The voice token stays at upstream's 10 s. If reconnects fail with it, stop and report to the owner; do not lengthen it.
- No external CDN at runtime: the RNNoise worklet and WASM are served by dablo's web image.
- The Mac has no Node toolchain. Unit tests, lint, typecheck and format run in CI (`Upstream test suites`, job `Web (lint, format, typecheck, unit)`); behaviour runs on the Pi test stack.
- Commits: Conventional Commits, scope `web`, `slc` or `teststack`, ending with the trailer `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- LAN addresses: existing `10.0.10.91` (Caddy), `.92` (LiveKit), `.93` (runner); new `10.0.10.94` (`02:42:0a:00:0a:5e`) for `e2e-peer`, confirmed free in Task 15 before use.

## Review Focus

Conditions the spec implies that are most likely to bite, each pinned by a test in the task named:

1. A reconnect that fires after the user pressed End call or switched channels leaves a second room connected in the background, or the retry counter is reset by the very path that retries (the old bug) so retries never stop. (Task 2: `leaving during backoff cancels the pending attempt`, `switching channel during backoff connects only the new channel`, `stops after 5 failed attempts`.)
2. A deafened user is published live after a reconnect: upstream's `connected` handler enables the mic from `micOn` alone and ignores `deafen`. (Task 2: `a deafened user stays silent after reconnecting`.)
3. A failed network-cut spec leaves the peer's iptables rules in place, so every later spec fails for an unrelated reason. (Task 15: `restore` runs in fixture teardown and `GET /net` is asserted `up` at fixture start.)
4. Hiding a panel or dragging the divider remounts `Messages`, losing scroll position and the composer draft. (Task 12: `SplitPanel` renders each child once; e2e `the composer draft survives hiding and showing the voice panel`.)
5. Quality gating mutates LiveKit's shared `ScreenSharePresets.original.resolution` (upstream does), so the offered "Source" tier changes after the limits change and between calls. (Task 9: `does not mutate ScreenSharePresets`.)

---

## Conventions used by every task

- **Red run (CI):** commit the failing test alone, `git push -f origin HEAD:refs/heads/wip/r3-<task>`, `gh workflow run "Upstream test suites" --ref wip/r3-<task>`, then `gh run watch $(gh run list --workflow "Upstream test suites" --branch wip/r3-<task> --limit 1 --json databaseId -q '.[0].databaseId')`. Expected: the web job fails, and `gh run view <id> --log-failed` names exactly the new tests. Workflow-dispatch on a `wip/` branch publishes no images.
- **Green run (CI):** amend the implementation into the same commit (one commit per feature), `git push origin upstream-refresh`, watch the newest `Upstream test suites` run on `upstream-refresh`. Expected: `Web (lint, format, typecheck, unit)` succeeds. Then `git push origin :wip/r3-<task>`.
- **Deploy to the Pi:** wait for `Docker: Web` on that commit to succeed, then `teststack/deploy.sh --tag sha-<full sha>`; verify `ssh dietpi@10.0.10.4 'docker inspect dablotest_web --format "{{.Config.Image}}"'` shows that tag.
- **Unit tests** are `*.test.ts` under `web/packages/client` (vitest `include: ["**/*.test.ts"]`, node environment). Under node, `solid-js` resolves to its server build where `createEffect` does not run; tests therefore target pure modules and class methods, as upstream's `rtc/state.test.ts` does. Alias imports (`@revolt/*`) are mocked with `vi.mock`, as there.
- **Upstream files edited** are listed under each task's **Files → Modify**; everything under **Create** is new.

## File structure

| Path (under `web/packages/client/` unless stated) | Responsibility |
|---|---|
| `components/rtc/reconnect.ts` | Retry policy: delay table, which disconnect reasons retry, `Reconnector` |
| `components/rtc/testing/fakeLivekit.ts` | Shared `FakeRoom` and `livekit-client` mock for rtc unit tests |
| `components/rtc/screenShareQualities.ts` | Pure quality table and server-limit gating |
| `components/rtc/support.ts` | `isScreenShareSupported()` (W9) |
| `components/client/soundOutput.ts` | Route an `HTMLAudioElement` to the chosen output device |
| `public/rnnoise/RNNoiseWorklet.js`, `rnnoise.wasm`, `LICENSE`, `SOURCE.txt` | Self-hosted noise-suppression files |
| `components/ui/components/layout/SplitPanel.tsx` | Vertical split with a pointer-driven divider |
| `components/ui/components/features/voice/split/splitState.ts` | Pure split helpers and section ids |
| `components/ui/components/features/voice/split/splitMode.ts` | Global `inSplitPane` signal |
| `components/ui/components/features/voice/split/VoiceSplitView.tsx` | Call pane above chat on a voice channel page |
| `components/ui/components/features/voice/split/PanelToggleButtons.tsx` | Hide/show voice and text panel buttons (W11) |
| `components/ui/components/features/voice/callCard/fitAllGrid.ts`, `FitAllGrid.tsx` | Fit-all layout maths and its grid |
| `components/ui/components/features/voice/callCard/ScreenShareAudioControls.tsx` | On-tile share volume slider and mute |
| `components/ui/components/features/voice/callCard/ConnectionQualityIcon.tsx` | Poor-connection icon |
| `components/ui/components/features/voice/callCard/ChangeQualityButton.tsx` | Mid-share quality button |
| `components/modal/modals/ScreenShareQualityChange.tsx` | Mid-share quality dialog |
| `web/packages/solid-livekit-components/src/audio/BoostAudioContext.ts` | Shared boost `AudioContext` |
| `web/packages/solid-livekit-components/src/signals/useConnectionQualityIndicator.ts` | Connection quality hook |
| `teststack/e2e/peer/Dockerfile`, `peer/server.mjs`, `lib/peer.ts` | Network-cuttable second browser host |
| `teststack/e2e/specs/reconnect.spec.ts`, `screenshare.spec.ts`, `callui.spec.ts`, `noise.spec.ts` | Behaviour scenarios |

## Order and parallelism

- **Wave 0 (independent, parallel worktrees):** Task 1 (harness fixes), Task 15 (peer infrastructure). Both are `teststack/` only; Task 15 edits `teststack/compose.yaml` and `run.sh` after Task 1, so merge Task 1 first.
- **Wave 1 (parallel worktrees, disjoint files):** chain A = Task 2 → Task 3 (`rtc/state.tsx`); Task 4 (slc signals); Task 5 (slc `AudioTrack.tsx`, `RoomAudioManager.tsx`); Task 6 (`public/rnnoise`, teststack env; touches `teststack/e2e/lib/session.ts`, so after Task 1); Task 7 (`Sounds.tsx`); Task 8 (`state/stores/Voice.ts`).
- **Wave 2 (sequential, shared files `rtc/state.tsx`, `Voice.ts`, `VoiceCallCardActions.tsx`, `ParticipantTile.tsx`):** Task 9 → 10 → 11 → 12 → 13 → 14. Task 9 needs Tasks 3 and 8; Task 14 needs Tasks 4 and 8.
- **Wave 3 (Pi):** Task 16 needs Tasks 1, 2, 3, 15 deployed; Task 17 needs everything.

---

### Task 1: Harness carry-overs from plan 1

**Files:**
- Modify: `teststack/e2e/lib/rtc.ts`, `teststack/e2e/lib/session.ts`, `teststack/e2e/specs/call.spec.ts`, `teststack/e2e/run.sh`
- Create: `tests/teststack/run-sh.bats`

**Interfaces:**
- Produces (`lib/rtc.ts`): `inboundAudioEnergy(page: Page): Promise<number | null>` (sum of `totalAudioEnergy` over inbound-rtp audio reports; `null` when no report carries the field); `expectAudible(page: Page, withinMs = 15_000, minRise = 0.01): Promise<void>`; `expectNotAudible(page: Page, forMs = 5_000, maxRise = 0.001): Promise<void>`. When energy is `null`: Chromium fails, Firefox adds annotation `energy-unreported` and passes on packets alone.
- Produces (`lib/session.ts`): `callStatus(page: Page, text: "Connected" | "Reconnecting" | "Disconnected"): Locator` = `page.locator("#floating").getByText(text, { exact: true })` (the call card portal), used by `joinVoice`.

- [ ] **Step 1: Write the failing bats test** `tests/teststack/run-sh.bats` with `ssh` and `rsync` stubbed on `PATH` (each appends its argv to `$BATS_TMPDIR/calls`):

```bash
@test "remote results are cleared before the run" {
  run teststack/e2e/run.sh --project=chromium
  rm_line=$(grep -n 'rm -rf .*test-results' "$BATS_TMPDIR/calls" | cut -d: -f1)
  run_line=$(grep -n 'compose --profile e2e run' "$BATS_TMPDIR/calls" | cut -d: -f1)
  [ -n "$rm_line" ] && [ "$rm_line" -lt "$run_line" ]
}
@test "a failed install copies nothing back and says so" {
  STUB_RUN_STATUS=1 STUB_NO_RESULTS=1 run teststack/e2e/run.sh
  [ "$status" -eq 1 ]
  [[ "$output" == *"no results produced"* ]]
  [ ! -d teststack/e2e/test-results ]
}
```

- [ ] **Step 2: Run** `bats tests/teststack/run-sh.bats`. Expected: 2 failures.
- [ ] **Step 3: Fix `run.sh`:** before the `docker compose … run`, `ssh "$PI" "rm -rf $REMOTE/test-results $REMOTE/playwright-report"`; after it, when neither directory exists remotely print `no results produced (install or startup failed)` and copy nothing.
- [ ] **Step 4: Run** `bats -r tests`. Expected: all pass (including `config.bats`).
- [ ] **Step 5: Add the energy helpers** to `lib/rtc.ts`, extend `rtcSummary` with total audio energy, and add `await expectAudible(a); await expectAudible(b);` to the audio test in `specs/call.spec.ts`.
- [ ] **Step 6: Tighten `joinVoice`** to `await expect(callStatus(page, "Connected")).toBeAttached({ timeout: 30_000 })`.
- [ ] **Step 7: Fix `twoInCall` cleanup:** create both pages inside the `try`; in `finally` screenshot and close each context independently (`Promise.allSettled`), so a failure creating or closing one never leaks the other.
- [ ] **Step 8: Run on the Pi** `teststack/e2e/run.sh --project=chromium specs/call.spec.ts`. Expected: 2 passed; the log shows `[rtc]` lines for audio packets and energy.
- [ ] **Step 9: Prove the energy check can fail:** temporarily add `await b.getByRole("button", { name: "Mute" }).first().click(); await expectAudible(a);` to a scratch copy of the spec, run it. Expected: fails with an energy rise below 0.01. Delete the scratch spec.
- [ ] **Step 10: Commit** `test(teststack): audio energy check, scoped call status, safe fixture teardown, no stale results`.

---

### Task 2: Reconnect on upstream's `connect()`

The review reported two bugs in dablo's old loop: `#cleanup()` (called at the start of every `connect()`) reset `#reconnectAttempts`, so retries never stopped; and the mic was forced on after reconnect. Upstream additionally enables the mic from `micOn` while ignoring `deafen`. The first step reproduces the counter bug class against a design that rebuilds the room on each attempt.

**Files:**
- Create: `components/rtc/reconnect.ts`, `components/rtc/testing/fakeLivekit.ts`, `components/rtc/reconnect.test.ts`
- Modify (upstream): `components/rtc/state.tsx` (`connect`, `disconnect`, the `connected`/`disconnected` listeners, new `reconnecting`/`signalReconnecting`/`reconnected` listeners), `components/rtc/components/InRoom.tsx` (one condition)

**Interfaces:**
- Produces (`reconnect.ts`):
  - `interface ReconnectPolicy { maxAttempts: number; baseDelayMs: number; maxDelayMs: number }`; `const RECONNECT_POLICY: ReconnectPolicy = { maxAttempts: 5, baseDelayMs: 1000, maxDelayMs: 16000 }`.
  - `reconnectDelay(attempt: number, policy?: ReconnectPolicy): number` = `min(base * 2^(attempt-1), max)`, attempt 1-based (1, 2, 4, 8, 16 s).
  - `shouldReconnect(reason: DisconnectReason | undefined): boolean`: false for `CLIENT_INITIATED`, `DUPLICATE_IDENTITY`, `PARTICIPANT_REMOVED`, `ROOM_DELETED`, `USER_REJECTED`; true otherwise, including `undefined`.
  - `class Reconnector { constructor(attempt: (n: number) => Promise<boolean>, policy?: ReconnectPolicy); schedule(): boolean /* false when exhausted */; succeeded(): void /* resets the count */; cancel(): void /* clears the timer and resets */; readonly attempts: number; readonly pending: boolean }`. `attempt` resolves `true` when the room connected. Only `succeeded()` and `cancel()` reset the count.
- Produces (`testing/fakeLivekit.ts`): `class FakeRoom` (records `options`, multi-listener `addListener`/`emit(event, ...args)`, `connect` controllable by `completeConnect()` / `failConnect(err)`, `localParticipant` with vi.fn `setMicrophoneEnabled`, `setCameraEnabled`, `setScreenShareEnabled`, `getTrackPublication`, `unpublishTrack`, flags `isCameraEnabled`, `isScreenShareEnabled`); `livekitClientMock` (Room, Track, VideoPresets, ScreenSharePresets with `h720fps15`, `h720fps30`, `h1080fps15`, `h1080fps30`, `original`, and `DisconnectReason`). Used via `vi.mock("livekit-client", async () => (await import("./testing/fakeLivekit")).livekitClientMock)`.
- Produces (`state.tsx`): `connect(channel, auth?)` unchanged signature; user-initiated `connect` and `disconnect` call `reconnector.cancel()`. Private `#open(channel: Channel, opts: { auth?: { url: string; token: string }; reconnect: boolean }): Promise<boolean>` holds upstream's body (wake lock, `isCurrent()` guards, latency probe, `joinCall`); during a reconnect it sets state `RECONNECTING`, not `CONNECTING`, and always calls `channel.joinCall` for a fresh token.
- State contract: SDK `reconnecting`/`signalReconnecting` → `RECONNECTING`; `reconnected` → `CONNECTED` (+ `succeeded()`); `disconnected` with `shouldReconnect` → `RECONNECTING` and `schedule()`; exhausted → `DISCONNECTED`, wake lock released, channel kept so the card shows "Disconnected". `connected` enables the mic with `micOn && !deafen` and writes `micOn` back only when it asked to enable.
- `InRoom` renders for `CONNECTED` or `RECONNECTING`.

- [ ] **Step 1: Write the failing test that reproduces the counter bug class** in `reconnect.test.ts` (fake timers; `createVoice(settings?)`, `channel()` and `zombies()` helpers as in `state.test.ts`, default settings `micOn: true, deafen: false`; `connectedVoice(settings?)` = create, join channel `a`, `finishJoin()`, `completeConnect()`, return the voice):

```ts
test("stops after 5 failed attempts even though every attempt rebuilds the room", async () => {
  const voice = await connectedVoice();            // one FakeRoom, CONNECTED
  FakeRoom.instances[0].emit("disconnected", DisconnectReason.SIGNAL_CLOSE);
  for (let i = 0; i < 10; i++) {
    await vi.advanceTimersByTimeAsync(20_000);
    FakeRoom.instances.at(-1)!.failConnect(new Error("down"));
  }
  expect(FakeRoom.instances).toHaveLength(1 + 5);
  expect(voice.state()).toBe("DISCONNECTED");
  expect(vi.getTimerCount()).toBe(0);
});
```

- [ ] **Step 2: Red run.** Expected: fails (no reconnect exists: 1 instance, state `DISCONNECTED` immediately).
- [ ] **Step 3: Add the remaining tests** to `reconnect.test.ts`:

```ts
test("reconnectDelay doubles from 1 s and caps at 16 s", () => {
  expect([1, 2, 3, 4, 5, 6].map((n) => reconnectDelay(n))).toEqual([1000, 2000, 4000, 8000, 16000, 16000]);
});
test("intentional disconnects do not reconnect", () => {
  for (const r of [CLIENT_INITIATED, DUPLICATE_IDENTITY, PARTICIPANT_REMOVED, ROOM_DELETED, USER_REJECTED])
    expect(shouldReconnect(r)).toBe(false);
  expect(shouldReconnect(undefined)).toBe(true);
});
test("backoff delays really apply between attempts", async () => {
  // after the drop: no new room at 999 ms, one at 1000 ms; after it fails, none at +1999, one at +2000
});
test("each attempt fetches a fresh token", async () => {
  // joinCall called once per attempt; room.connect called with that attempt's token
});
test("a successful reconnect resets the count", async () => {
  // fail 4, succeed, drop again: 5 more attempts are allowed
});
test("state is RECONNECTING during backoff and attempts, CONNECTED after", async () => {
  // drop → state RECONNECTING (not DISCONNECTED or READY); attempt succeeds → CONNECTED; voice.channel() never cleared
});
test("SDK reconnecting/reconnected events surface RECONNECTING then CONNECTED", async () => {
  // emit("reconnecting") → RECONNECTING, emit("reconnected") → CONNECTED, no new FakeRoom created
});
test("a muted user is still muted after reconnecting", async () => {
  // settings.micOn = false: every setMicrophoneEnabled call on the new room has arg false; settings.micOn stays false
});
test("a deafened user stays silent after reconnecting", async () => {
  // settings { micOn: true, deafen: true }: new room's setMicrophoneEnabled called with false; micOn stays true; deafen stays true
});
test("leaving during backoff cancels the pending attempt", async () => {
  // drop, voice.disconnect(), advance 60 s: no new FakeRoom, timer count 0, releaseWakeLock called
});
test("switching channel during backoff connects only the new channel", async () => {
  // drop, voice.connect(b) completes, advance 60 s: zombies(voice) empty, voice.channel().id === "b"
});
test("the wake lock is held while reconnecting and released when giving up", async () => {
  // releaseWakeLock not called during attempts 1-4; called once after the 5th fails
});
test("an intentional disconnect (DUPLICATE_IDENTITY) does not retry", async () => {
  // advance 60 s: no new FakeRoom, state DISCONNECTED
});
```

- [ ] **Step 4: Implement** `reconnect.ts` and the `state.tsx` changes per the Interfaces block; `InRoom.tsx`: `(voice.state() === "CONNECTED" || voice.state() === "RECONNECTING")`.
- [ ] **Step 5: Green run.** Expected: all `reconnect.test.ts` tests and upstream's `state.test.ts` pass.
- [ ] **Step 6: Commit** `feat(web): reconnect voice calls with capped backoff, keeping mute and deafen`.

---

### Task 3: `adaptiveStream` and `dynacast`

**Files:**
- Modify (upstream): `components/rtc/state.tsx` (the `new Room({...})` options, two keys)
- Test: `components/rtc/reconnect.test.ts` (add one test; same FakeRoom)

**Interfaces:**
- Consumes: `FakeRoom.options` from Task 2.

- [ ] **Step 1: Write the failing test**

```ts
test("Room is created with adaptiveStream and dynacast and upstream's 720p defaults", async () => {
  await connectedVoice();
  const o = FakeRoom.instances[0].options;
  expect(o.adaptiveStream).toBe(true);
  expect(o.dynacast).toBe(true);
  expect(o.publishDefaults.audioPreset).toBeUndefined();          // no musicHighQuality
  expect(o.publishDefaults.videoEncoding).toBe(VideoPresets.h720.encoding);
});
```

- [ ] **Step 2: Red run.** Expected: fails on `adaptiveStream`.
- [ ] **Step 3: Add** `adaptiveStream: true, dynacast: true` to the Room options. Leave upstream's capture and encoding defaults as they are (720p camera, `h720fps30` share default).
- [ ] **Step 4: Green run.** Expected: pass.
- [ ] **Step 5: Commit** `feat(web): enable adaptive stream and dynacast for voice rooms`.

---

### Task 4: solid-livekit-components hook leak fixes and connection quality hook

Patch on the vendored subtree, byte-for-byte dablo's tested change (see `git diff a67176da7f0580ea9fdad22e58a963668f047fca pre-refresh:web/packages/solid-livekit-components -- src/signals`), minus formatting-only hunks. livekit-client stays at upstream's resolved `2.22.3` (patched); no `package.json` or lockfile change.

No unit test: the client's vitest runs under node, where `solid-js` resolves to its server build and effects never run, and the subtree has no test runner. Adding a DOM test environment would edit upstream's `vitest.config.ts`. Coverage is the CI build (`build:deps` builds the subtree with tsup + d.ts) and the Task 17 scenario that toggles a camera five times.

**Files:**
- Modify (subtree): `src/signals/internal/useObservableState.ts`, `src/signals/useIsMuted.ts`, `src/signals/useMediaTrackBySourceOrName.ts`, `src/signals/useTracks.ts`, `src/signals/index.ts`
- Create (subtree): `src/signals/useConnectionQualityIndicator.ts`

**Interfaces:**
- Produces: `useConnectionQualityIndicator(participant?: Participant): Accessor<ConnectionQuality>` exported from `solid-livekit-components`.

- [ ] **Step 1: Apply the leak fixes:** every `createEffect` that returned a cleanup function (React style, ignored by Solid) registers it with `onCleanup`; the React dependency-array second arguments are removed; multi-signal updates from one observable emission are wrapped in `batch`; the `console.info('attaching!')` in `useMediaTrackBySourceOrName` goes.
- [ ] **Step 2: Commit** `fix(slc): unsubscribe hook observers on cleanup and batch track updates`.
- [ ] **Step 3: Add** `useConnectionQualityIndicator.ts` (from `pre-refresh`) and its export in `signals/index.ts` (replacing the `// TODO: useConnectionQualityIndicator` line).
- [ ] **Step 4: Green run.** Expected: web job passes (the subtree builds in `build:deps`).
- [ ] **Step 5: Commit** `feat(slc): connection quality indicator hook`.

---

### Task 5: Shared boost `AudioContext`, and quiet `RoomAudioManager`

**Files:**
- Create (subtree): `web/packages/solid-livekit-components/src/audio/BoostAudioContext.ts`
- Modify (subtree): `src/components/participant/AudioTrack.tsx`
- Modify (upstream): `components/rtc/components/RoomAudioManager.tsx` (delete two `console.info` lines)
- Test: `components/rtc/boostAudioContext.test.ts` (imports `../../../solid-livekit-components/src/audio/BoostAudioContext`; the file has no imports, so it runs under node with a stubbed global `AudioContext`)

**Interfaces:**
- Produces: `class BoostAudioContext { add(trackSid: string, track: MediaStreamTrack, volume: number): GainNode; setVolume(trackSid: string, volume: number): void; remove(trackSid: string): void; setSinkId(deviceId: string): Promise<void>; dispose(): void }` and `export const boostAudioContext: BoostAudioContext`. Fix over dablo's version: `setSinkId` stores the id; a context created later applies the stored id before the first source connects; `""`/`"default"` are not applied.

- [ ] **Step 1: Write the failing tests** (fake `AudioContext` records `setSinkId` calls and created nodes; fake `MediaStream`):

```ts
test("a sink chosen before any boosted track exists is applied when the context is created", async () => {
  const b = new BoostAudioContext();
  await b.setSinkId("speaker-2");
  b.add("t1", fakeTrack(), 2);
  expect(FakeAudioContext.instances).toHaveLength(1);
  expect(FakeAudioContext.instances[0].sinkIds).toEqual(["speaker-2"]);
});
test("all boosted tracks share one context", () => { /* add t1, t2 → 1 instance */ });
test("remove disconnects that track's nodes only", () => {});
test("changing the sink later re-routes the live context", async () => {});
test("dispose closes the context and a later add creates a new one with the stored sink", () => {});
```

- [ ] **Step 2: Red run.** Expected: module not found.
- [ ] **Step 3: Implement** `BoostAudioContext.ts`; in `AudioTrack.tsx` replace the per-track `AudioContext` with `boostAudioContext` (keyed by `track.sid`), call `boostAudioContext.setSinkId(activeDeviceId())` in an effect, remove the track in `onCleanup` and when volume drops to ≤ 1.
- [ ] **Step 4: Green run.** Expected: 5 pass.
- [ ] **Step 5: Commit** `feat(slc): share one boost AudioContext and keep the chosen output device`.
- [ ] **Step 6: Remove** the two `console.info` calls in `RoomAudioManager.tsx`; green run; commit `chore(web): drop debug logging from RoomAudioManager`.

---

### Task 6: Self-hosted RNNoise worklet

`RNNoiseNode.loadModule(ctx, cdn)` (livekit-rnnoise-processor 3.0.2) loads `cdn + "RNNoiseWorklet.js"` with `new URL(...)` (so the value must be **absolute and end in `/`**) and fetches `cdn + "rnnoise.wasm"`; the npm package does not ship these files. The default is `https://cdn.jsdelivr.net/gh/dadadah/livekit-rnnoise-processor@5edbd8a06a95c2c1736d38458ed34793e8d90bae/dist/`. Vite copies `public/` into `dist/`, which upstream's image serves with sirv, so the files are served at `/rnnoise/` with no Dockerfile change.

**Files:**
- Create: `public/rnnoise/RNNoiseWorklet.js` (sha256 `14fbc044a0f81cf7880c66e1bfb4162bf4d0a15935104d2a63ec66b268c619d7`), `public/rnnoise/rnnoise.wasm` (sha256 `f4a9474de4b1dcf53c5a8f96ec5dfb8034f92aae87fd5dbeb10fe5570d079d9a`, 848 860 bytes), `public/rnnoise/LICENSE` (the repo's Apache-2.0 license), `public/rnnoise/SOURCE.txt` (repo, commit, URLs, both sha256s)
- Modify: `teststack/compose.yaml` (`web.environment.VITE_RNNOISE_WORKLET_CDN_URL: https://dablo-test.kildall.ar/rnnoise/`), `teststack/e2e/lib/session.ts` (`prepareContext`), `tests/teststack/config.bats`

**Interfaces:**
- Produces: worklet base URL `https://<host>/rnnoise/`. Hand-off to plan 6: the live compose sets `VITE_RNNOISE_WORKLET_CDN_URL=https://dablo.kildall.ar/rnnoise/`.
- Produces (`session.ts`): by default `prepareContext` aborts `**/rnnoise/**` (same reason as before: RNNoise removes the fake tones) and still aborts the jsdelivr URL; `E2E_ALLOW_RNNOISE=1` lifts only the self-hosted block. `noisePage(page): { cdnRequests: string[] }` records any request to `cdn.jsdelivr.net`.

- [ ] **Step 1: Write the failing bats tests** in `tests/teststack/config.bats`:

```bash
@test "web serves the RNNoise worklet itself" {
  run yq '.services.web.environment.VITE_RNNOISE_WORKLET_CDN_URL' "$R/compose.yaml"
  [ "$output" = "https://dablo-test.kildall.ar/rnnoise/" ]
}
@test "no external CDN in the rendered stack" {
  run grep -rn 'jsdelivr' "$R"
  [ "$status" -ne 0 ]
}
```

- [ ] **Step 2: Run** `bats tests/teststack/config.bats`. Expected: the first fails.
- [ ] **Step 3: Fetch the two files** from `https://raw.githubusercontent.com/Dadadah/livekit-rnnoise-processor/5edbd8a06a95c2c1736d38458ed34793e8d90bae/dist/`, check both sha256 values above (abort on mismatch), add `LICENSE` and `SOURCE.txt`. Set the compose env; update `prepareContext`.
- [ ] **Step 4: Run** `bats -r tests`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(web): serve the RNNoise worklet from the web image` (the `public/rnnoise` files) and `test(teststack): point RNNoise at the self-hosted worklet` (teststack files).
- [ ] **Step 6: After deploy, verify from the Mac:** `curl -sS --resolve dablo-test.kildall.ar:443:10.0.10.91 -o /dev/null -w '%{http_code} %{content_type}\n' https://dablo-test.kildall.ar/rnnoise/RNNoiseWorklet.js` prints `200 text/javascript…`; the same for `rnnoise.wasm` prints `200` and `shasum -a 256` of the download equals the pinned value. Behaviour is proven in Task 17 (`noise.spec.ts`).

---

### Task 7: Sounds through the selected output device

**Files:**
- Create: `components/client/soundOutput.ts`, `components/client/soundOutput.test.ts`
- Modify (upstream): `components/client/Sounds.tsx` (constructor parameter, one call in `playSound`, `SoundContext` passes the getter)

**Interfaces:**
- Produces: `routeToOutputDevice(node: HTMLAudioElement, deviceId: string | undefined): Promise<void>` (calls `node.setSinkId(deviceId)` when supported and `deviceId` is neither empty nor `"default"`; never rejects).
- `SoundController` constructor becomes `(soundState: Sounds, outputDevice: () => string | undefined = () => undefined)`; `playSound` stays synchronous and plays after `routeToOutputDevice(...).finally(...)`. `SoundContext` passes `() => state.voice.preferredAudioOutputDevice`. (W8: upstream's getter already returns the output device; nothing to carry.)

- [ ] **Step 1: Write the failing tests**

```ts
test("sets the sink before playing", async () => { /* fake node: setSinkId spy resolves; called with "spk" */ });
test("skips default and empty ids", async () => { /* undefined, "", "default" → setSinkId not called */ });
test("a rejected setSinkId still resolves", async () => { /* setSinkId rejects NotFoundError → resolves */ });
test("browsers without setSinkId are left alone", async () => {});
```

- [ ] **Step 2: Red run.** Expected: module not found.
- [ ] **Step 3: Implement** and wire `Sounds.tsx`.
- [ ] **Step 4: Green run.** Expected: 4 pass.
- [ ] **Step 5: Commit** `feat(web): play call sounds on the chosen output device`.

---

### Task 8: Per-share volume and mute storage fixes

Upstream's `getScreenShareVolume` uses `|| 1.0` (0 becomes 100%), `getScreenShareMuted` defaults to `true`, and `clean()` keeps only `muted === true` entries, so an explicitly unmuted share is dropped on reload and comes back muted: the reviewer's suspicion is true by reading. `getUserVolume` has the same `||` flaw and is fixed in the same commit.

**Files:**
- Modify (upstream): `components/state/stores/Voice.ts` (`getScreenShareVolume`, `getScreenShareMuted`, `getUserVolume`, the `screenShareMutes` block of `clean`)
- Create: `components/state/stores/Voice.screenShare.test.ts`

**Interfaces:**
- Produces: `getScreenShareVolume(id) = stored ?? 1.0`; `getScreenShareMuted(id) = stored ?? false`; `clean` keeps every boolean in `screenShareMutes`. Tests build the store with a fake state `{ get: () => cleaned, set: vi.fn() } as unknown as State`.

- [ ] **Step 1: Write the failing tests**

```ts
test("volume 0 stays 0", () => expect(storeWith({ screenShareVolumes: { u: 0 } }).getScreenShareVolume("u")).toBe(0));
test("user volume 0 stays 0", () => expect(storeWith({ userVolumes: { u: 0 } }).getUserVolume("u")).toBe(0));
test("a share nobody touched is audible", () => expect(storeWith({}).getScreenShareMuted("u")).toBe(false));
test("an unmuted share is remembered after reload", () => {
  const reloaded = storeWith(JSON.parse(JSON.stringify({ screenShareMutes: { u: false } })));
  expect(reloaded.getScreenShareMuted("u")).toBe(false);
  expect(new Voice({} as State).clean({ screenShareMutes: { u: false } }).screenShareMutes).toEqual({ u: false });
});
test("a muted share stays muted after reload", () => {});
test("non-boolean mutes are dropped", () => {});
```

- [ ] **Step 2: Red run.** Expected: the first four fail.
- [ ] **Step 3: Implement.** **Step 4: Green run.** Expected: pass, and upstream's `Voice.test.ts` still passes.
- [ ] **Step 5: Commit** `fix(web): keep screen-share volume 0 and unmuted state across reloads`.

---

### Task 9: Screen-share quality tiers (1440p, 4K, 15/60 fps)

**Files:**
- Create: `components/rtc/screenShareQualities.ts`, `components/rtc/screenShareQualities.test.ts`, `components/rtc/screenShareStart.test.ts`
- Modify (upstream): `components/state/stores/Voice.ts` (`ScreenShareQualityName`, `ScreenShareQualityNames`, `screenShareFrameRate` field/default/clean/getter/setter), `components/rtc/state.tsx` (`getEnabledScreenShareQualities` body; `toggleScreenshare`'s `callback` and the "don't ask" branch), `components/modal/modals/ScreenShareSettings.tsx` (frame-rate button group)
- Test: extend `Voice.screenShare.test.ts`

**Interfaces:**
- Produces (`Voice.ts`): `type ScreenShareQualityName = "low" | "high" | "qhd" | "uhd" | "text"`; `type ScreenShareFrameRate = 15 | 30 | 60`; `ScreenShareFrameRates: ScreenShareFrameRate[] = [15, 30, 60]`; store field `screenShareFrameRate` (default `30`, `clean` keeps only those values).
- Produces (`screenShareQualities.ts`): `type ScreenShareQuality` (moved from `state.tsx`, unchanged shape); `limitAllows(limit: [number, number], width: number, height: number): boolean` (0 = unlimited, as upstream); `buildScreenShareQualities(limit: [number, number], frameRate: ScreenShareFrameRate): Partial<Record<ScreenShareQualityName, ScreenShareQuality>>`; `SCREEN_SHARE_BITRATES`. Tiers: `low` 1280×720 always; `high` 1920×1080, `text` source@5 fps (both gated on 1920×1080, as upstream); `qhd` 2560×1440 gated on 2560×1440; `uhd` 3840×2160 gated on 3840×2160. `fullName`: `720p 30FPS`, `1080p 60FPS`, `1440p 15FPS`, `4K 30FPS`, `Source 5FPS`. Motion tiers use `contentHint: "motion"` and the chosen frame rate; `text` ignores it. Encodings: 720p and 1080p at 15/30 fps use LiveKit's `ScreenSharePresets.h720fps15/h720fps30/h1080fps15/h1080fps30`; `text` uses a copy of `ScreenSharePresets.original` (never mutated); the rest `maxBitrate` from this table, `maxFramerate` = fps:

| | 15 fps | 30 fps | 60 fps |
|---|---|---|---|
| 720p | preset | preset | 3 000 000 |
| 1080p | preset | preset | 8 000 000 |
| 1440p | 4 000 000 | 8 000 000 | 12 000 000 |
| 4K | 8 000 000 | 15 000 000 | 20 000 000 |

- `Voice.getEnabledScreenShareQualities()` keeps its signature and returns `buildScreenShareQualities(this.limits().video_resolution, this.#settings.screenShareFrameRate)`. The share `callback` recomputes qualities at call time (the frame rate may have changed in the dialog). New private helper `#applyQuality(pub: LocalTrackPublication, quality: ScreenShareQuality): Promise<void>` wraps `videoTrack.applyScreenShareConstraints({ resolution: { width, height, frameRate }, contentHint }, encoding)`; Task 10 reuses it.
- Upstream bug fixed here: with "Don't ask me again" set and no desktop picker, `toggleScreenshare` never applies a quality, so the share stays at the 640×480@5 fps capture forced in `rtc/index.ts`. Now that branch applies the saved quality and audio choice.
- `ScreenShareSettings.tsx`: a second `Form2.ButtonGroup` (`15 FPS` / `30 FPS` / `60 FPS`, hidden when `text` is selected) bound to a new `frameRate` control; on submit it always stores `voice.screenShareFrameRate` before calling `props.callback`. Callback signature unchanged. The desktop `ScreenSharePicker` receives the new tiers through `qualities` automatically; its frame-rate control belongs to plan 5.

- [ ] **Step 1: Write the failing tests** (`screenShareQualities.test.ts`, livekit-client mocked via `fakeLivekit`):

```ts
test.each([
  [[1280, 720], ["low"]],
  [[1920, 1080], ["low", "high", "text"]],
  [[2560, 1440], ["low", "high", "qhd", "text"]],
  [[3840, 2160], ["low", "high", "qhd", "uhd", "text"]],
  [[0, 0], ["low", "high", "qhd", "uhd", "text"]],
])("limit %j offers %j", (limit, names) => expect(Object.keys(buildScreenShareQualities(limit, 30)).sort()).toEqual([...names].sort()));
test("60 fps uses the table on every motion tier; text stays 5 fps", () => {
  const q = buildScreenShareQualities([0, 0], 60);
  expect(q.uhd!.encoding).toEqual({ maxBitrate: 20_000_000, maxFramerate: 60 });
  expect(q.low!.resolution.frameRate).toBe(60);
  expect(q.text!.resolution.frameRate).toBe(5);
});
test("720p and 1080p at 15/30 fps use LiveKit's presets", () => {
  expect(buildScreenShareQualities([0, 0], 30).low!.encoding).toBe(ScreenSharePresets.h720fps30.encoding);
  expect(buildScreenShareQualities([0, 0], 15).high!.encoding).toBe(ScreenSharePresets.h1080fps15.encoding);
});
test("does not mutate ScreenSharePresets", () => {
  const before = structuredClone(ScreenSharePresets.original.resolution);
  buildScreenShareQualities([1920, 1080], 30); buildScreenShareQualities([3840, 2160], 60);
  expect(ScreenSharePresets.original.resolution).toEqual(before);
});
test("text matches the limit and its aspect ratio; 0 when unlimited", () => {});
```

  `Voice.screenShare.test.ts`: `frame rate defaults to 30, keeps 60, drops 45`; `quality names include qhd and uhd after clean`. `screenShareStart.test.ts` (connected `Voice` on `FakeRoom`; `setScreenShareEnabled` resolves a fake publication whose `videoTrack.applyScreenShareConstraints` is a spy): `with "don't ask again" a new share applies the saved quality` (settings `screenShareQualityAsk: false, screenShareQuality: "qhd", screenShareFrameRate: 60` → spy called once with `{ resolution: { width: 2560, height: 1440, frameRate: 60 }, contentHint: "motion" }` and `{ maxBitrate: 12_000_000, maxFramerate: 60 }`).
- [ ] **Step 2: Red run.** Expected: the new tests fail.
- [ ] **Step 3: Implement** per the Interfaces block.
- [ ] **Step 4: Green run.** Expected: all pass, including upstream's `state.test.ts`.
- [ ] **Step 5: Commit** `feat(web): 1440p, 4K and 15/60 fps screen-share tiers gated by the server limit`.

---

### Task 10: Change quality mid-share

**Files:**
- Create: `components/modal/modals/ScreenShareQualityChange.tsx`, `components/ui/components/features/voice/callCard/ChangeQualityButton.tsx`, `components/rtc/screenShareChange.test.ts`
- Modify (upstream): `components/rtc/state.tsx` (new method and signal), `components/modal/types.ts` (one union member), `components/modal/modals.tsx` (one import, one case), `components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx` (one line after the share button)

**Interfaces:**
- Consumes: `buildScreenShareQualities`, `#applyQuality` (Task 9).
- Produces (`state.tsx`): `activeScreenShareQuality: Accessor<ScreenShareQualityName | undefined>` (set when a share's quality is applied, cleared when it stops); `changeScreenShareQuality(name: ScreenShareQualityName, frameRate?: ScreenShareFrameRate): Promise<boolean>` → `false` (no side effects) when not sharing or the tier is not offered under the current limit; otherwise stores the frame rate when given, applies constraints to the live track, never calls `setScreenShareEnabled` or `unpublishTrack`, returns `true`.
- Produces (modal): `{ type: "screen_share_quality"; qualities: { name: ScreenShareQualityName; fullName: string }[]; current: ScreenShareQualityName; frameRate: ScreenShareFrameRate; callback: (name: ScreenShareQualityName, frameRate: ScreenShareFrameRate) => void }`; dialog title `t\`Change quality\``, actions Cancel / `t\`Apply\``; cancel leaves the share untouched.
- Produces: `ChangeQualityButton(props: { size: "xs" | "sm" })`: `IconButton` with `Symbol` `tune`, tooltip/label `t\`Change quality\``, shown only while `voice.screenshare()`; on apply calls `changeScreenShareQuality` and shows `useSnackbar().show({ message: t\`Could not change quality\` })` on `false`.

- [ ] **Step 1: Write the failing tests** (`screenShareChange.test.ts`; `sharingVoice({ limit })` = `connectedVoice` with the instance limit mocked, settings `screenShareQualityAsk: false, screenShareQuality: "low"`, then `toggleScreenshare()` resolving a fake publication `pub` whose `videoTrack.applyScreenShareConstraints` is a spy):

```ts
test("applies the new tier to the live track without restarting the share", async () => {
  const { voice, room, pub } = await sharingVoice({ limit: [0, 0] });
  expect(await voice.changeScreenShareQuality("uhd", 60)).toBe(true);
  expect(pub.videoTrack.applyScreenShareConstraints).toHaveBeenLastCalledWith(
    { resolution: { width: 3840, height: 2160, frameRate: 60 }, contentHint: "motion" },
    { maxBitrate: 20_000_000, maxFramerate: 60 });
  expect(room.localParticipant.setScreenShareEnabled).toHaveBeenCalledTimes(1); // only the original start
  expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled();
  expect(voice.activeScreenShareQuality()).toBe("uhd");
});
test("refuses a tier above the server limit", async () => { /* limit 1920x1080, "uhd" → false, spy not called again */ });
test("does nothing when not sharing", async () => { /* → false */ });
```

- [ ] **Step 2: Red run.** **Step 3: Implement.** **Step 4: Green run.** Expected: 3 pass.
- [ ] **Step 5: Commit** `feat(web): change screen-share quality mid-share via applyScreenShareConstraints`.

---

### Task 11: Call-bar carries: camera extras (W10), share support (W9), status icons (W5), flattened group corners (W3)

Four commits, one per item.

**Files:**
- Create: `components/rtc/support.ts`, `components/rtc/camera.test.ts`
- Modify (upstream): `components/rtc/state.tsx` (`toggleCamera`, new `videoPermission` getter), `components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx` (camera and share buttons), `components/ui/components/features/voice/VoiceStatefulUserIcons.tsx`, `components/ui/components/features/voice/VoiceChannelPreview.tsx`, `components/ui/components/design/Button.tsx`

**Interfaces:**
- Produces: `type ToggleCameraResult = { success: true } | { success: false; error: "not_connected" | "permission_denied" | "no_device" | "unknown" }`; `toggleCamera(): Promise<ToggleCameraResult>` (maps `NotAllowedError` → `permission_denied`, `NotFoundError` → `no_device`; no error modal; `video()` reflects `isCameraEnabled` after failure); `get videoPermission(): boolean` = `!!this.channel()?.havePermission("Video")`.
- Produces: `isScreenShareSupported(): boolean` (`typeof navigator.mediaDevices?.getDisplayMedia === "function"`).

- [ ] **Step 1 (W10): Write the failing tests** in `camera.test.ts`: `NotAllowedError → permission_denied`, `NotFoundError → no_device`, `other errors → unknown`, `success → { success: true } and video() true`, `no room → not_connected`, `no error modal is opened` (`openModal` not called), `videoPermission follows the channel's Video permission`.
- [ ] **Step 2: Red run.** **Step 3: Implement**; camera button: disabled with tooltip `t\`You don't have permission to share video\`` when `!voice.videoPermission` (upstream's `limits().video` check and its tooltip stay), icon `videocam` / `videocam_off`, snackbar on failure: `t\`Camera access was denied. Check your browser permissions.\``, `t\`No camera found on this device.\``, `t\`Could not toggle the camera.\``.
- [ ] **Step 4: Green run.** Commit `feat(web): camera button reports permission and missing-device errors`.
- [ ] **Step 5 (W9):** share button disabled with tooltip `t\`Your browser doesn't support screen sharing\`` when `!isScreenShareSupported()`. Green run; commit `feat(web): disable screen share where the browser cannot capture`.
- [ ] **Step 6 (W5):** only the hard-coded flags still apply: `camera_video` is a valid Material Symbols name today (codepoint `f7a6` in Google's current codepoints list), so `VoiceStatefulUserIcons.tsx` keeps upstream's icon. In `VoiceChannelPreview.tsx`'s live participant, replace `camera={false}` and `screenshare={false}` with `useIsMuted` on `Track.Source.Camera` / `Track.Source.ScreenShare` (negated). Commit `fix(web): show live camera and screen-share icons in the voice channel preview`.
- [ ] **Step 7 (W3):** in `Button.tsx` add the `outline: "none"` base rule, a `{ shape: "square", group: "connected", css: { borderRadius: 0 } }` compound variant, and set the inner corners of every `connected-start` / `connected-end` size to `0` (outer corners keep `var(--max-radius)`). Upstream's call bar uses separate buttons, not a connected group, so the visible effect is on the connected groups in `AppearanceMenu.tsx` and `CompositionMediaPicker.tsx`, exactly as dablo's change had; do not regroup the call bar. Green run; commit `style(web): flatten inner corners of connected button groups`.

---

### Task 12: Split view on upstream's call card, with hide/show panel buttons (W11)

Design: the call card stays upstream's floating card. `VoiceSplitView` puts upstream's mount marker at the top of `<main>` and a `SplitPanel` below it: the top pane is an empty sized box, the bottom pane holds the channel's `Messages` and composer (written once in `TextChannel.tsx`). The mount reports the top pane's rect; while the user is in this channel's call and `voice.layout()` is `undefined`, the card fills that pane. Upstream's `collapsed`, `expanded` (fills `<main>`) and `fullscreen` modes keep their behaviour; in those modes the top pane is hidden. Hiding the voice panel moves the card off-screen through upstream's existing "not shown" branch.

**Files:**
- Create: `components/ui/components/layout/SplitPanel.tsx`, `components/ui/components/features/voice/split/splitState.ts`, `splitState.test.ts`, `splitMode.ts`, `VoiceSplitView.tsx`, `PanelToggleButtons.tsx`, `components/state/stores/Layout.panelSizes.test.ts`
- Modify (upstream): `components/state/stores/Layout.ts` (`panelSizes` field, default, clean, two methods), `components/ui/components/layout/index.ts` (export), `components/ui/components/features/voice/callCard/VoiceCallCard.tsx` (`Info.pane`, `Info.hidden`, one effect branch, mount props), `components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx` (one line), `src/interface/channels/text/TextChannel.tsx` (wrap Messages + composer), `src/interface/channels/ChannelHeader.tsx` (one line)

**Interfaces:**
- Produces (`Layout.ts`): `panelSizes: Record<string, number>` (ratios; `clean` keeps finite numbers in `[0.05, 0.95]`); `getPanelSize(id: string, defaultValue: number): number`; `setPanelSize(id: string, value: number): void`.
- Produces (`splitState.ts`): `VOICE_PANEL_SECTION = "VOICE_PANEL"`, `TEXT_PANEL_SECTION = "TEXT_PANEL"` (both default visible, via `layout.getSectionState(id, true)`), `SPLIT_RATIO_ID = "VOICE_TEXT_DIVIDER"`, `DEFAULT_SPLIT_RATIO = 0.4`, `MIN_TOP_PX = 130`, `MIN_BOTTOM_PX = 120`; `clampRatio(ratio: number, containerPx: number, minTopPx: number, minBottomPx: number): number`; `ratioFromPointer(clientY: number, rect: { top: number; height: number }, minTopPx: number, minBottomPx: number): number`; `canHidePanel(panel: "voice" | "text", visible: { voice: boolean; text: boolean }): boolean` (false when the other panel is hidden).
- Produces (`splitMode.ts`): `inSplitPane: Accessor<boolean>`, `setInSplitPane: Setter<boolean>` (module-level signal, set by the call card effect).
- Produces: `SplitPanel(props: { top: JSX.Element; bottom: JSX.Element; topVisible: boolean; bottomVisible: boolean; ratio: number; onRatioChange: (ratio: number) => void; minTopPx?: number; minBottomPx?: number; topRef?: (el: HTMLDivElement) => void })`. Each child is rendered exactly once (no `Switch`); a hidden pane gets `display: none`; the divider (role `separator`, `aria-orientation="horizontal"`, `aria-label={t\`Resize call and chat\`}`, `tabindex=0`, ArrowUp/ArrowDown ±0.05) exists only when both are visible and uses `pointerdown` + `setPointerCapture` + `pointermove`/`pointerup`/`pointercancel` on the divider (mouse, pen, touch), `touch-action: none`.
- Produces: `VoiceSplitView(props: { channel: Channel; children: JSX.Element })`; split is active when `voice.channel()?.id === props.channel.id && voice.layout() === undefined`; top visible = active && voice panel shown; bottom visible = text panel shown or not active.
- `VoiceChannelCallCardMount` gains optional props `pane?: () => HTMLElement | undefined` and `hidden?: boolean`; `Info` gains `pane?: DOMRect; hidden?: boolean`. Effect order: fullscreen → expanded → **new** `inf.pane && layout undefined && drawer shown` (fill pane, `setInSplitPane(true)`) → upstream's pos branch → `!inCall() || inf?.hidden` (off-screen) → float. Every other branch sets `setInSplitPane(false)`.
- Produces (`PanelToggleButtons.tsx`): `PanelToggleButtons(props: { size: "xs" | "sm" })` with two `IconButton`s labelled `t\`Hide voice panel\`` (`tv_off`) and `t\`Hide text chat\`` / `t\`Show text chat\`` (`speaker_notes_off` / `chat`), each disabled with tooltip `t\`One panel must stay visible\`` when `!canHidePanel`; rendered in the actions bar when `props.size === "sm" && inSplitPane()`. `ShowVoicePanelButton(props: { channel: Channel })` in the header: `IconButton` labelled `t\`Show voice panel\`` (`videocam`), shown when the user is in this channel's call and the voice panel is hidden. Nothing of upstream's header call button, double-click join or status icons is removed.

- [ ] **Step 1: Write the failing tests.** `splitState.test.ts`:

```ts
test("ratioFromPointer maps the pointer to a ratio", () => expect(ratioFromPointer(300, { top: 100, height: 800 }, 130, 120)).toBeCloseTo(0.25));
test("clampRatio keeps both panes above their minimums", () => {
  expect(clampRatio(0.01, 800, 130, 120)).toBeCloseTo(130 / 800);
  expect(clampRatio(0.99, 800, 130, 120)).toBeCloseTo(1 - 120 / 800);
});
test("a pane too small for both minimums yields the top minimum", () => {});
test("one panel always stays visible", () => {
  expect(canHidePanel("voice", { voice: true, text: false })).toBe(false);
  expect(canHidePanel("text", { voice: true, text: true })).toBe(true);
});
```

  `Layout.panelSizes.test.ts` (mocks `@revolt/instance/Instance` and `@revolt/routing`): `panelSizes default to empty`, `clean keeps a stored ratio`, `clean drops non-numbers, NaN and values outside 0.05–0.95`, `getPanelSize falls back to the default`.
- [ ] **Step 2: Red run.** Expected: the new files' tests fail.
- [ ] **Step 3: Implement** in this order, one commit each: `Layout.ts` + test (`feat(web): persist panel sizes in the layout store`); `SplitPanel.tsx` + `splitState.ts` (`feat(web): pointer-driven split panel`); `splitMode.ts`, `VoiceSplitView.tsx`, `VoiceCallCard.tsx` and `TextChannel.tsx` edits (`feat(web): call above chat in a resizable split view`); `PanelToggleButtons.tsx`, actions and header lines (`feat(web): hide and show the voice and text panels`). In `TextChannel.tsx` the existing `<Show when={canConnect()} fallback={…NewMessages…}>` keeps only its fallback (the mount moves into `VoiceSplitView`), and `Messages` + `MessageComposition` move, unchanged and once, inside `<VoiceSplitView channel={props.channel}>` when `canConnect()`, or stay as they are otherwise (a `Show` whose two branches both render one shared local `ChannelMessages` component defined in the same file is acceptable; three copies are not).
- [ ] **Step 4: Green run.** Expected: lint, format, typecheck and all tests pass. Behaviour is asserted in Task 17 (`callui.spec.ts`).

---

### Task 13: Fit-all grid and compact tiles inside the split pane

**Files:**
- Create: `components/ui/components/features/voice/callCard/fitAllGrid.ts`, `fitAllGrid.test.ts`, `FitAllGrid.tsx`
- Modify (upstream): `VoiceCallCardActiveRoom.tsx` (`Participants`: one `Show` around `Grid`), `ParticipantTile.tsx` (`compact` prop and cva variant)

**Interfaces:**
- Consumes: `inSplitPane` (Task 12).
- Produces: `interface FitAllGrid { columns: number; rows: number; tileWidth: number; tileHeight: number; hideOverlay: boolean; compact: boolean }`; `computeFitAllGrid(width: number, height: number, count: number): FitAllGrid | null` — dablo's algorithm (`pre-refresh` `VoiceCallCardActiveRoom.tsx:141-235`): constants `OVERLAY_HEIGHT_THRESHOLD = 120`, `COMPACT_WIDTH_THRESHOLD = 100`, `COMPACT_HEIGHT_THRESHOLD = 80`, `MAX_TILE_WIDTH = 480`, `gap = 8`, `padding = 8`, 16:9 tiles, choose the column count maximising tile area with every tile fitting.
- `FitAllGrid()` renders `TrackLoop` over `voice.vidTracks()` with `ParticipantTile compact={grid.compact} hideOverlay={grid.hideOverlay}`, sizes via `--vc-tile-width`, measures itself with `createResizeObserver`. Used only when `inSplitPane() && !voice.focusId()`; focused view and every other layout stay upstream's.
- `ParticipantTile` props become `{ focus?: boolean; compact?: boolean; hideOverlay?: boolean }`, read through `splitProps`, never spread into `tile()` beyond its variants.

- [ ] **Step 1: Write the failing tests**

```ts
test("nothing to lay out", () => expect(computeFitAllGrid(0, 400, 3)).toBeNull());
test("two tiles in a wide pane sit side by side", () => expect(computeFitAllGrid(1200, 400, 2)!.columns).toBe(2));
test("every tile fits inside the pane", () => {
  for (const [w, h, n] of [[800, 300, 5], [400, 900, 4], [1600, 200, 9]]) {
    const g = computeFitAllGrid(w, h, n)!;
    expect(g.columns * g.rows).toBeGreaterThanOrEqual(n);
    expect(g.rows * g.tileHeight + (g.rows - 1) * 8).toBeLessThanOrEqual(h - 16 + 0.5);
    expect(g.columns * g.tileWidth + (g.columns - 1) * 8).toBeLessThanOrEqual(w - 16 + 0.5);
  }
});
test("tiles never exceed 480 px wide", () => {});
test("a 130 px pane makes tiles compact and hides overlays", () => {
  const g = computeFitAllGrid(1000, 130, 6)!;
  expect(g.compact).toBe(true);
  expect(g.hideOverlay).toBe(true);
});
```

- [ ] **Step 2: Red run.** **Step 3: Implement.** **Step 4: Green run.** Expected: 5 pass.
- [ ] **Step 5: Commit** `feat(web): fit-all participant grid with compact tiles in the split pane`.

---

### Task 14: On-tile screen-share volume and mute, and poor-connection icon

**Files:**
- Create: `callCard/ScreenShareAudioControls.tsx`, `callCard/ConnectionQualityIcon.tsx`
- Modify (upstream): `callCard/ParticipantTile.tsx` (overlay row only)

**Interfaces:**
- Consumes: `useConnectionQualityIndicator` (Task 4); `getScreenShareVolume/Muted` fixed (Task 8).
- Produces: `ScreenShareAudioControls(props: { userId: string })`: an `IconButton` (`volume_off` when muted, `volume_up` above 100 %, else `volume_down`; label `t\`Mute screen share\`` / `t\`Unmute screen share\``) and a `Slider` with upstream's context-menu range (`min 0`, `max 3`, `step 0.1`, label `n%`), collapsed while muted; its wrapper stops `click` and `pointerdown` propagation so using it never toggles focus. Rendered on every remote screen-share tile (whether or not audio is published), in place of upstream's `no_sound` symbol, which stays for the sharer's own tile.
- Produces: `ConnectionQualityIcon(props: { participant: Participant })`: renders `signal_cellular_alt_1_bar` in `var(--md-sys-color-error)` with tooltip `t\`Poor connection\`` only for `ConnectionQuality.Poor` or `Lost`; shown on camera/avatar and screen-share tiles.
- Kept from upstream: the tile's `UserContextMenu` (screen-share-aware), and no speaking border on screen shares (`speaking: !isScreenShare() && isSpeaking()` stays as is).

- [ ] **Step 1: Implement** both components and the overlay row (the logic they display is unit-tested in Tasks 4 and 8; behaviour in Task 17).
- [ ] **Step 2: Green run.** Expected: lint, format, typecheck pass.
- [ ] **Step 3: Commit** `feat(web): screen-share volume and mute on the tile` and `feat(web): poor-connection icon on call tiles` (two commits).

---

### Task 15: A second browser host whose network can be cut

**Mechanism.** A real cut needs per-client network control, and the existing clients are browser contexts in one container. Chromium's offline emulation (`context.setOffline`, `Network.emulateNetworkConditions`) only affects requests through the browser's network service (HTTP, WebSocket); WebRTC's UDP media sockets bypass it, so media would keep flowing and the test would prove nothing, and Firefox has no equivalent. Instead, client B runs in its own container, `e2e-peer`, a Playwright browser server on the LAN at `10.0.10.94` with `cap_add: NET_ADMIN`. The runner drives it with `chromium.connect()` over an internal control bridge, and asks it to drop all traffic to and from `10.0.10.91` and `10.0.10.92` with iptables. Because the control bridge is `internal: true` (no gateway), the cut leaves the peer no other route to the stack, while the runner keeps controlling it.

**Files:**
- Create: `teststack/e2e/peer/Dockerfile`, `teststack/e2e/peer/server.mjs`, `teststack/e2e/lib/peer.ts`, `teststack/e2e/specs/peer.spec.ts`
- Modify: `teststack/compose.yaml`, `teststack/e2e/run.sh`, `teststack/README.md`, `tests/teststack/config.bats`

**Interfaces:**
- Produces (compose, profile `e2e`): service `e2e-peer`, `build: { context: ./e2e, dockerfile: peer/Dockerfile }`, image `dablotest-e2e-peer:local`, container `dablotest_e2e_peer`, `cap_add: [NET_ADMIN]`, `init: true`, `shm_size: 1gb`, `extra_hosts: ["dablo-test.kildall.ar:10.0.10.91"]`, env `CTL_IP=172.31.93.3`, networks `lan-macvlan` (`10.0.10.94`, `02:42:0a:00:0a:5e`) and `dablotest_e2ectl` (`172.31.93.3`). Network `dablotest_e2ectl`: bridge, `internal: true`, subnet `172.31.93.0/29`. Service `e2e` also joins `dablotest_e2ectl` at `172.31.93.2` and gets env `E2E_PEER=172.31.93.3`.
- `peer/Dockerfile`: `FROM mcr.microsoft.com/playwright:v1.65.2-noble`, installs `iptables`, `WORKDIR /opt/peer`, copies `package.json`, `package-lock.json` and runs `npm ci`, copies `peer/server.mjs`, runs as root (iptables needs it), `CMD ["node", "server.mjs"]`.
- `peer/server.mjs`: `chromium.launchServer({ host: CTL_IP, port: 3000, wsPath: "/pw", args: [<the three Chromium fake-media flags from playwright.config.ts>] })`; an HTTP server on `CTL_IP:3001` with `POST /net/cut`, `POST /net/loss?percent=<1-90>` (iptables `statistic --mode random`), `POST /net/restore`, `GET /net` → `{"state":"up"|"cut"|"loss"}`. Rules live in a chain `E2E_NETCUT` jumped from `INPUT` and `OUTPUT`; `restore` flushes it. It binds only to `CTL_IP`, so nothing on the LAN can reach it.
- `lib/peer.ts`: `connectPeer(): Promise<Browser>`; `cutNetwork(): Promise<void>`; `lossyNetwork(percent: number): Promise<void>`; `restoreNetwork(): Promise<void>`; `networkState(): Promise<"up" | "cut" | "loss">`; fixture `peerInCall` on `test` from `lib/session.ts`: `{ a: Page /* local */, b: Page /* on the peer */, ca, cb, server }`, same setup as `twoInCall`; at start it asserts `networkState() === "up"`, in teardown it always calls `restoreNetwork()` before screenshots and closing.
- `run.sh`: after syncing, `docker compose --profile e2e up -d --build e2e-peer` and wait until `GET /net` answers from the `e2e` container; in an `EXIT` trap, `docker compose --profile e2e rm -sf e2e-peer`.

- [ ] **Step 1: Confirm the address and subnet are free.** From the Mac: `ping -c1 -t1 10.0.10.94` fails and `arp -an | grep '10\.0\.10\.94)'` shows no complete entry. On the Pi: `docker network ls -q | xargs docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}} {{end}}' | tr ' ' '\n' | grep -c '^172\.31\.93\.'` prints `0`; `ip route | grep -c 172.31.93` prints `0`. If either is taken, stop and report.
- [ ] **Step 2: Check memory:** `ssh dietpi@10.0.10.4 free -m`: `available` above 2000 MB with the stack up. Otherwise stop and report.
- [ ] **Step 3: Write the failing bats tests** in `config.bats`: `the control network has no gateway` (`yq '.networks.dablotest_e2ectl.internal'` = `true`), `only e2e-peer has NET_ADMIN` (`yq '[.services[] | select(.cap_add) ] | length'` = `1` and it is `e2e-peer`). The existing "every macvlan service pins ip and mac" and "no host-published ports" tests must keep passing.
- [ ] **Step 4: Run** `bats -r tests`. Expected: the two new tests fail. **Step 5: Implement**; run again, expected all pass.
- [ ] **Step 6: Prove the cut is real.** Write `specs/peer.spec.ts` with one test using `peerInCall`: `await expectMediaFlowing(b, "audio")`; `cutNetwork()`; after 3 s, B's `inboundPackets(b, "audio")` rises by fewer than 5 over the next 5 s, `b.evaluate(() => fetch("/api/").then(() => "ok", () => "failed"))` is `"failed"`, and `networkState()` is `"cut"`; `restoreNetwork()`; `networkState()` is `"up"`. Run `teststack/e2e/run.sh --project=chromium specs/peer.spec.ts`. Expected: pass. Then `ssh dietpi@10.0.10.4 'docker ps -a --filter name=dablotest_e2e_peer -q' | wc -l` prints `0` (removed by the trap).
- [ ] **Step 7: Document** the peer, its address and the control bridge in `teststack/README.md`.
- [ ] **Step 8: Commit** `test(teststack): network-cuttable peer browser for reconnect scenarios`.

---

### Task 16: Reconnect with the 10-second token (decision gate)

**Files:**
- Create: `teststack/e2e/specs/reconnect.spec.ts`

**Interfaces:**
- Consumes: `peerInCall`, `cutNetwork`, `restoreNetwork` (Task 15); `callStatus`, `expectAudible`, `expectNotAudible` (Task 1); reconnect (Task 2) deployed.

Scenarios (Chromium; each uses `peerInCall`; `test.setTimeout(300_000)`):

1. `a muted client returns to the call after a short network cut, still muted` — B clicks the `Mute` button (aria-label from its tooltip); `expectNotAudible(a)`; `cutNetwork()` for 8 s; `callStatus(b, "Reconnecting")` is attached within 20 s; `restoreNetwork()`; `callStatus(b, "Connected")` attached within 60 s; `expectMediaFlowing(b, "audio")` and `expectAudible(b)` (A to B works); `expectNotAudible(a)` (B is still silent); B's mic button is labelled `Unmute`.
2. `a client returns after a cut longer than the voice token lifetime` — B unmuted; cut 45 s (more than four 10 s token lifetimes, long enough for the SDK's own resume to give up); restore; `Connected` within 90 s; `expectMediaFlowing` and `expectAudible` on both A and B; A's page lists B once in the call (no ghost duplicate participant tile: exactly one tile with B's username).
3. `a deafened client stays deafened and silent after reconnecting` — B clicks `Deafen`; cut 8 s; restore; `Connected`; B's deafen button is labelled `Undeafen`; `expectNotAudible(a)`.

- [ ] **Step 1: Write the spec.** **Step 2: Deploy** the image containing Tasks 2 and 3 (Conventions). **Step 3: Run** `teststack/e2e/run.sh --project=chromium specs/reconnect.spec.ts`. Expected: 3 passed.
- [ ] **Step 4: Gate.** If scenario 2 fails while 1 passes, collect `docker logs dablotest_livekit 2>&1 | grep -i -E 'token|unauthor|expired|join'`, the B console and the trace, and **stop: report to the owner** that reconnects fail with the 10 s token. Do not change the token lifetime or `voice_client.rs`.
- [ ] **Step 5: Look at the screenshots** of both clients after scenario 2: two participants, status not "Disconnected".
- [ ] **Step 6: Commit** `test(teststack): network-cut reconnect scenarios with the 10 s voice token`.

---

### Task 17: Behaviour scenarios for screen share, call UI, sounds and noise suppression

**Files:**
- Create: `teststack/e2e/specs/screenshare.spec.ts`, `teststack/e2e/specs/callui.spec.ts`, `teststack/e2e/specs/noise.spec.ts`
- Modify: `teststack/e2e/lib/rtc.ts` (`senderEncoding(page: Page, kind: "video"): Promise<{ maxBitrate?: number; maxFramerate?: number } | null>` from `RTCRtpSender.getParameters().encodings[0]` of the screen-share sender; `inboundVideoTrackIds(page: Page): Promise<string[]>` from inbound-rtp `trackIdentifier`), `teststack/e2e/lib/session.ts` (`startScreenShare(page, opts?: { quality?: string; fps?: 15 | 30 | 60; dontAsk?: boolean })` picks the button by its `fullName` text, e.g. `4K 60FPS` → quality `4K`, fps `60 FPS`)

The test stack's `[features.limits]` come from `config/Revolt.toml` (`video_resolution = [3840, 2160]`), so every tier is offered. Fake capture is smaller than 4K, so tiers are asserted on the publisher's sender encoding and on video reaching the viewer, not on decoded frame size.

`screenshare.spec.ts` (Chromium, `twoInCall`):
- `every quality tier can be chosen` — for each of `720p`, `1080p`, `1440p`, `4K` × `15/30/60 FPS` and `Source 5FPS`: start, `senderEncoding(a)` equals the Task 9 table (`maxFramerate` = fps; `maxBitrate` = table or LiveKit preset), `expectMediaFlowing(b, "video")`, stop. `test.setTimeout(600_000)`.
- `changing quality mid-share keeps the viewer's stream` — share at `720p 30FPS`; record `inboundVideoTrackIds(b)`; open `Change quality` and apply `4K 60FPS`; `senderEncoding(a)` becomes `{ maxBitrate: 20_000_000, maxFramerate: 60 }`; B's track ids unchanged and `expectMediaFlowing(b, "video")` holds; no `Screen Share Settings` dialog reappeared on A.
- `"don't ask again" applies the saved quality` — first share with `1440p 60FPS` and `Don't ask me again`; stop; start again: no dialog, `senderEncoding(a)` is `{ maxBitrate: 12_000_000, maxFramerate: 60 }`.
- `per-share volume 0 survives a reload and shares start audible` — on B, the tile's mute button reads `Mute screen share` (default audible); set the slider to 0; reload B, rejoin, watch the share again: the slider reads `0%`, not `100%`; click mute, reload: the button reads `Unmute screen share`; unmute, reload: it reads `Mute screen share`.
- `using the tile controls does not toggle focus` — clicking the mute button leaves the focus layout unchanged.

`callui.spec.ts` (Chromium, `twoInCall`; one Firefox smoke `split view renders on Firefox`):
- `the call sits above the chat and the divider ratio persists` — the `separator` named `Resize call and chat` exists; drag it with the mouse 100 px down; reload; the top pane's height ratio is within ±0.02 of the dragged ratio.
- `the divider follows a touch pointer` — dispatch `pointerdown`/`pointermove`/`pointerup` with `pointerType: "touch"` on the separator; the ratio changes.
- `hide and show panels; one always stays visible` — `Hide text chat` hides the composer; `Hide voice panel` is then disabled; `Show text chat`; `Hide voice panel` moves the card off-screen and the header shows `Show voice panel`; clicking it restores the card.
- `the composer draft survives hiding and showing the voice panel` — type a draft, hide and show the voice panel, drag the divider: the draft text is unchanged and `Messages` was not re-created (a marker attribute set on the message list element via `page.evaluate` is still present).
- `all tiles fit the split pane; a small pane gives compact tiles` — A and B turn cameras on, A shares its screen (3 tiles): each `.vc_tile` box lies inside the top pane's box; drag the divider to the minimum: tile overlays hide the usernames.
- `upstream's layouts still work from the split view` — `Collapse call window`, `Maximize call window`, `Restore call window`, the fullscreen button: each changes the card's box as upstream does, and returning to the default re-enters the split pane.
- `clicking a tile focuses it with upstream's focused view` — click B's tile on A: the large focused tile and `Hide Others` button appear; click again: back to the fit-all grid.
- `upstream's entry points are intact` — leaving the call shows `Join the voice channel` in the header; double-clicking the voice channel in the sidebar joins it.
- `the camera toggles and the preview shows it` — `Start camera` → B receives video, A's button reads `Stop camera` with icon `videocam`, and the sidebar voice-channel preview on B shows A's camera icon (W5).
- `a camera toggled five times keeps matching tiles` — five on/off cycles; after each, B's tile shows video exactly when A's camera is on (regression for Task 4's `useIsMuted` fix).
- `a lossy client shows the poor-connection icon` — uses `peerInCall` and `lossyNetwork(30)`: on A, B's tile shows the `Poor connection` icon within 30 s; after `restoreNetwork()` it disappears within 60 s.
- `call sounds play on the preferred output device` — an init script wraps `HTMLMediaElement.prototype.setSinkId` to record ids; set `voice.preferredAudioOutputDevice` to `"e2e-sink"` through the app's state (`localStorage`) before joining; when B joins, the recorded ids include `"e2e-sink"`.
- `an adaptive-stream viewer resumes video after the pane is shown again` — B hides the voice panel for 10 s while A's camera is on, shows it: `expectMediaFlowing(b, "video")`.

`noise.spec.ts` (skipped unless `E2E_ALLOW_RNNOISE=1`):
- `noise suppression loads from dablo, not a CDN` — an init script wraps `AudioWorkletNode` to record processor names; join a call with the default setting (`noiseSupression: "enhanced"`); responses for `/rnnoise/RNNoiseWorklet.js` and `/rnnoise/rnnoise.wasm` are `200` from `dablo-test.kildall.ar`; the recorded names include `RNNoiseWorklet`; `cdnRequests` is empty; the console has no `WASM not initialized`.

- [ ] **Step 1: Write the specs and helpers.** **Step 2: Deploy** the image with all web tasks.
- [ ] **Step 3: Run** `teststack/e2e/run.sh --project=chromium`. Expected: every spec passes (`noise.spec.ts` skipped).
- [ ] **Step 4: Run** `E2E_ALLOW_RNNOISE=1 teststack/e2e/run.sh --project=chromium specs/noise.spec.ts`. Expected: 1 passed.
- [ ] **Step 5: Run** `teststack/e2e/run.sh --project=firefox specs/smoke.spec.ts specs/call.spec.ts specs/callui.spec.ts`. Expected: pass; Chromium-only tests skipped.
- [ ] **Step 6: Look at every screenshot** in `teststack/e2e/test-results/` for the split view, fit-all grid, compact tiles, on-tile controls and the poor-connection icon; record anything wrong as a failure, not a note.
- [ ] **Step 7: Record** the run (image tag, pass counts, the reconnect result and the token decision) in `teststack/README.md`.
- [ ] **Step 8: Commit** `test(teststack): screen share, call UI, sounds and noise suppression scenarios`.

---

## Verdict rows not planned here, and why

- Desktop screen picker (thumbnails, IPC, sender-origin check) and the picker's frame-rate control: plan 5. The picker already receives the new tiers through `qualities`.
- `CallMessagesPanel`: dropped by the verdict; nothing to do.
- Focused view: taken from upstream unchanged (used as is in Tasks 13 and 17).
- W8 (`preferredAudioOutputDevice` getter): already correct upstream; nothing to carry.
- W16 (dablo's sound manager and three mp3 files): not carried (proposed default stands); upstream's sounds are used.

## Done when

- `Upstream test suites` is green on `upstream-refresh` with the new unit tests; `bats -r tests` passes locally.
- On the Pi, `reconnect.spec.ts` passes with the 10 s token (or the owner has the failure report), and every other spec in Tasks 15 and 17 passes on Chromium, the Firefox subset passes, and the RNNoise run passes.
- Every change inside `web/` is one of the named commits above.
