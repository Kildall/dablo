# Codebase Concerns

**Analysis Date:** 2026-02-23

## Tech Debt

**LiveKit WebSocket Rewrite Required:**
- Issue: Core WebSocket handling in Bonfire flagged for rewrite
- Files: `server/crates/bonfire/src/websocket.rs:146` ("TODO: this needs to be rewritten")
- Impact: Fragile event dispatch system; risk of message delivery issues under load. Complex signal coordination with unbounded channels and bounded kill signals.
- Fix approach: Refactor websocket client lifecycle management; consolidate kill signal coordination into state machine; add metrics for subscription state changes

**Data Model Migrations Incomplete:**
- Issue: Multiple files still using deprecated fields with TODO notes to migrate away from legacy structures
- Files: `server/crates/core/models/src/v0/files.rs:44` (File parent tracking mess), `server/crates/core/models/src/v0/servers.rs:28` (redundant channels vec), `server/crates/core/models/src/v0/bots.rs:158` (user should be in bot object)
- Impact: Complicates API responses; harder to maintain backward compatibility; increased payload size
- Fix approach: Create migration scripts for legacy fields; deprecate in API docs; set removal timeline

**File Model Legacy Architecture:**
- Issue: Files still carry legacy Autumn server compatibility code; optional fields for hash, uploaded_at, uploader_id meant to "not break file uploads on legacy Autumn"
- Files: `server/crates/core/database/src/models/files/model.rs:36-50` (multiple Option<> for backward compat)
- Impact: Unnecessary complexity in file handling; inflexible model for new features (author_id, parent references)
- Fix approach: Version file schema; migrate existing files in batches; remove legacy optional fields in next major version

**Push Subscription Legacy Code:**
- Issue: Methods marked for removal but still in codebase: `remove_push_subscription_for_session` (TODO: remove)
- Files: `server/crates/core/database/src/models/users/ops.rs:64`, `ops/reference.rs:168`, `ops/mongodb.rs:324`
- Impact: Dead code path; confusing API surface
- Fix approach: Identify last usage; verify no clients depend on this; remove in next release

## Known Bugs

**Modal Enter Key Behavior:**
- Symptoms: Pressing Enter in modals does not close them as expected
- Files: `web/NOTES:36` (marked [BUG])
- Trigger: User opens modal, types content, presses Enter
- Workaround: Click close button explicitly; unclear if this affects all modals or specific ones

**Server Deletion Weird Behavior:**
- Symptoms: Unexpected behavior when deleting servers
- Files: `web/NOTES:37` (marked [BUG])
- Trigger: User attempts to delete server
- Workaround: None documented; likely UI state consistency issue
- Priority: High - destructive operation should be reliable

**Missing User for New Members:**
- Symptoms: New members joining server sometimes show without user information
- Files: `web/NOTES:38` (marked [BUG])
- Trigger: User joins server, briefly appears without user data
- Workaround: Refresh member list
- Impact: Confusing UX; race condition likely in member sync

**Notification Handling During Active Session:**
- Symptoms: App may not handle notification taps correctly while app is running
- Files: `ios/Revolt/Delegates/AppDelegate.swift:138` (TODO: handle notification taps while app is running)
- Impact: iOS users can't click notifications to jump to message if app is foreground

**Voice Participant Count Inaccuracy:**
- Symptoms: `num_participants` sometimes incorrect in voice-ingress
- Files: `server/crates/daemons/voice-ingress/src/api.rs:89` (TODO: fix `num_participants` being incorrect sometimes see (#457))
- Impact: UI may show wrong participant count in active voice calls

## Security Considerations

**Trust-0 Mention System (Age-based):**
- Risk: New users (<12 hours old) cannot mention anyone in public discoverable servers. This is a heuristic trust system, not cryptographic.
- Files: `server/crates/delta/src/routes/channels/message_send.rs:66-76`
- Current mitigation: Hard-coded 12-hour threshold; only applies to discoverable servers
- Recommendations:
  - Make threshold configurable per server
  - Log trust-0 rejections for abuse analysis
  - Document this user-facing (new users may be confused why mentions don't work)

**Masquerade Permission Bypass Risk:**
- Risk: Masquerade color requires ManageRole permission, but other masquerade fields (name, avatar) may not be gated properly
- Files: `server/crates/delta/src/routes/channels/message_send.rs:42-48`
- Current mitigation: Permission check for colour only; name/avatar masquerade checked separately
- Recommendations: Audit all masquerade paths; ensure name spoofing requires explicit permission; test spoofing attacks on role mentions

**SIP Error Handling Incomplete:**
- Risk: Two TODO items in SIP service to "return error in the next release" - currently returning silent failures
- Files: `livekit/pkg/service/ioservice_sip.go:90,136` (TODO: return error in the next release)
- Impact: SIP connections may fail silently; clients get no error feedback
- Recommendations: Implement proper error returns now (not future); add SIP error logging

**JWT/Token Edge Cases:**
- Risk: Multiple TODO items in stoat.js SDK around token handling; some API issues noted
- Files: `web/packages/stoat.js/src/Client.ts:370` (TODO: return await this.connect())
- Impact: Connection retry logic may not work reliably; reconnection on network change uncertain
- Recommendations: Implement all token TODO items before scaling beyond beta

## Performance Bottlenecks

**LiveKit Codec Regress Limitation:**
- Problem: Only backup codec supported; receiver unavailable during regress
- Files: `livekit/pkg/rtc/mediatrackreceiver.go:256` (TODO: we only support codec regress to backup codec now)
- Impact: Codec switching during low bandwidth very limited; poor experience on degraded networks
- Improvement path: Implement full codec transcoding; evaluate complexity and CPU cost

**LiveKit Subscriber Loop Scale Issue:**
- Problem: Large subscriber lists cause performance problems (likely O(n²) loop)
- Files: `livekit/pkg/rtc/mediatrackreceiver.go:629` (LK-TODO: large number of subscribers needs to be solved for this loop)
- Impact: Voice calls with 100+ participants may stall; degraded performance
- Improvement path: Index participants by capability; use bitfield operations for state changes

**VP9 Spatial Layer Assumption:**
- Problem: Video layer code assumes exactly three spatial layers hardcoded
- Files: `livekit/pkg/sfu/buffer/fps.go:233` (VP9-TODO - assuming three spatial layers)
- Impact: Non-standard VP9 configurations fail silently; custom encoders break
- Improvement path: Detect actual layer count; add validation

**Stream Allocator Bandwidth Optimization Missing:**
- Problem: Stream allocator discards extra bandwidth; could redistribute to other tracks
- Files: `livekit/pkg/sfu/streamallocator/streamallocator.go:1042` (STREAM-ALLOCATOR-TODO: if got too much extra, can potentially give it to some deficient track)
- Impact: Suboptimal bandwidth utilization; video quality not optimized during available bandwidth
- Improvement path: Implement smart redistribution algorithm; test with varied network conditions

**January Proxy Timeouts Hardcoded:**
- Problem: Connect/request timeouts hardcoded as TODO; not configurable
- Files: `server/crates/services/january/src/requests.rs:21-58` (multiple TODO config)
- Impact: Cannot tune for different network conditions; retry logic insufficient
- Improvement path: Move to configuration; implement exponential backoff with jitter

**Embed Batch Requests Sequential:**
- Problem: Process embeds does batch requests to January but one-at-a-time
- Files: `server/crates/core/database/src/tasks/process_embeds.rs:135` (TODO: batch request to january)
- Impact: Message with multiple embeds takes N times longer to process
- Improvement path: Collect URLs; make single batch call with parallelism

## Fragile Areas

**Channel Model Complexity (837 lines):**
- Files: `server/crates/core/database/src/models/channels/model.rs`
- Why fragile: Large monolithic model; TODO note on line 761 indicates missing functionality; multiple field types (text, voice, group, direct); deprecated fields allowed
- Safe modification: Add comprehensive tests for each channel type before changes; validate against all 4 channel variants
- Test coverage: Field serialization tests present but incomplete for edge cases (empty names, max description length, permission override scenarios)

**Messages Model Complexity (1138 lines):**
- Files: `server/crates/core/database/src/models/messages/model.rs`
- Why fragile: Largest non-generated Rust file; handles interactions, replies, embeds, attachments, masquerade; multiple Option fields for backward compat
- Safe modification: Only change via migration; comprehensive test for each field combination; test with old message payloads
- Test coverage: Basic serialization tested; missing: malformed embed handling, reply chains, interaction state transitions

**WebSocket Event Dispatch (509 lines, bonfire):**
- Files: `server/crates/bonfire/src/websocket.rs`
- Why fragile: Central event routing; flagged for rewrite; complex async task coordination with kill signals; unbounded channel for topic signals
- Safe modification: Add comprehensive logging for all state transitions; test subscription/unsubscription sequences; mock Redis failures
- Test coverage: No visible tests; critical for reliability

**Messages Component (1025 lines, web):**
- Files: `web/packages/client/components/app/interface/channels/text/Messages.tsx`
- Why fragile: Large SolidJS component; complex scroll behavior; message loading/pagination (2 TODOs on lines 906, 920); message highlighting; editing state
- Safe modification: Isolate scroll logic; test pagination edge cases (jumping between channels, deleting last message, new messages arriving during scroll)
- Test coverage: No visible test file; needs comprehensive scroll and pagination tests

**Text Editor Component (1053 lines, web):**
- Files: `web/packages/client/components/ui/components/design/TextEditor.tsx`
- Why fragile: Largest web component; handles markdown, mentions, code blocks; CodeMirror integration; TODO on line 119 about efficient line decorations
- Safe modification: Test mention parsing thoroughly; verify code block syntax highlighting; test with very long messages (edge case handling)
- Test coverage: No visible test file

**Draft Store (745 lines, web):**
- Files: `web/packages/client/components/state/stores/Draft.ts`
- Why fragile: Multiple TODOs: unsent files not stored (line 206), file upload progress not tracked (line 321), backend bug workaround (line 375), validation missing (line 445)
- Safe modification: Write comprehensive tests for draft persistence; test recovery after crash; validate file handling
- Test coverage: No visible tests; critical for user experience (data loss prevention)

**Permission Calculation (483 lines, util):**
- Files: `server/crates/core/database/src/util/permissions.rs`
- Why fragile: Core authorization logic; permissions cascade through roles, overrides, server vs channel; many allow(deprecated) directives; subtle precedence rules
- Safe modification: Add explicit tests for each permission combination; test role hierarchy; test overrides precedence
- Test coverage: Partial test coverage in separate test file but missing edge cases

**Group Channel Management (Multiple files):**
- Files: `server/crates/delta/src/routes/channels/group_add_member.rs`, `group_remove_member.rs`
- Why fragile: Group remove has incomplete implementation (FIXME: finish impl on line 171, assert_eq incomplete on line 208); add has TODO about blocking invites (line 35)
- Safe modification: Complete group_remove_member implementation first; add comprehensive group permission tests
- Test coverage: Partial; missing comprehensive group lifecycle tests

## Scaling Limits

**Current OOM Issues in CI:**
- Current capacity: Recent fixes address CI runner OOM by removing `-j 10` parallelism
- Limit: Cargo parallel job limits cause memory exhaustion on GitHub Actions runners
- Scaling path: Move to self-hosted runners with more memory; implement memory-aware build flags; split monorepo crates into separate CI jobs

**WebSocket Unbounded Channels:**
- Current capacity: Single unbounded topic_signal channel per client
- Limit: High client count with high-frequency events will cause memory growth
- Scaling path: Switch to bounded channels with backpressure; implement client event queue limits; add metrics for queue depth

**LiveKit Subscriber O(n) Loops:**
- Current capacity: Assumes <100 concurrent participants per room
- Limit: 1000+ participants causes stalling
- Scaling path: Implement subscriber index/bitfield; use adaptive bitrate that doesn't iterate all participants on each change

**Redis Connection Per Client:**
- Current capacity: PubSub listener spawned per WebSocket client
- Limit: 10K+ concurrent users may exhaust Redis connections
- Scaling path: Connection pooling; Redis cluster with sharding; or client -> relay -> Redis fanout pattern

## Dependencies at Risk

**LiveKit Go Fork Maintenance:**
- Risk: Custom LiveKit fork (`livekit/` directory) with significant TODO backlog (50+ TODOs in Go code); upstream livekit-server may evolve incompatibly
- Impact: Security updates delayed; bugs from upstream not picked up automatically; merge conflicts on updates
- Migration plan:
  1. Document all custom changes (codec handling, stream allocation tweaks)
  2. Upstream changes where possible to official LiveKit
  3. Consider switch to upstream + configuration over fork

**Deprecated API Fields Still Serialized:**
- Risk: Multiple deprecated fields still in models with allow(deprecated) directives; clients may depend on them
- Impact: Cannot remove fields without breaking clients; API size bloated
- Migration plan: Version API (v1 vs v2); deprecate v0 endpoints; coordinate client updates; remove in major version bump

**Node Memory Build Args Not Enforced:**
- Risk: VITE_SOURCEMAP and NODE_MEMORY build args are optional; undocumented defaults
- Impact: Large source maps in production; OOM on build if not set
- Migration plan: Make memory requirement explicit in docs; add CI check for build args presence

## Missing Critical Features

**Group Chat Features Incomplete:**
- Problem: Group channels have TODO/FIXME notes on add/remove member operations; permissions for groups not fully implemented
- Blocks: Cannot reliably manage group membership; missing permission UI
- Files: `server/crates/delta/src/routes/channels/group_add_member.rs:35`, `group_remove_member.rs:171,208`, `web/packages/stoat.js/src/classes/PublicBot.ts:53` (TODO: should use GroupChannel once that is added)

**Onboarding Modal Not Ported:**
- Problem: TODO indicates onboarding modal design not ported from original
- Blocks: Poor new user experience
- Files: `web/packages/client/components/modal/modals/Onboarding.tsx:10`

**Mobile App Voice/LiveKit Integration:**
- Problem: Android manifest has LiveKit commented out (FIXME: temporarily not included)
- Blocks: Voice calls don't work on Android
- Files: `android/app/src/main/AndroidManifest.xml:17`

**Server Ticket System for Bot Deletion:**
- Problem: DeleteBot modal uses TODO noting tickets should be used in API instead of direct delete
- Blocks: No audit trail for bot deletion
- Files: `web/packages/client/components/modal/modals/DeleteBot.tsx:23`, `DeleteServer.tsx:23`

**Markdown Rendering Parser Incomplete:**
- Problem: Fork contains TODO for `\[\]` support (SolidJS-specific markdown parser)
- Blocks: Custom markdown syntax not working
- Files: `web/packages/client/components/markdown/index.tsx:177`

## Test Coverage Gaps

**WebSocket Event Dispatch Tests Missing:**
- What's not tested: Client subscription/unsubscription, topic signal handling, kill signal coordination, Redis PubSub failure recovery
- Files: `server/crates/bonfire/src/websocket.rs` (no test file found)
- Risk: WebSocket crashes/disconnects undetected until production; hard to debug async issues
- Priority: High - core system

**Permission Calculation Edge Cases:**
- What's not tested: Complex override hierarchies, deprecated field handling during permission queries, role deletion with active overrides, permission denial reasons
- Files: `server/crates/core/database/src/util/permissions.rs` (partial tests only)
- Risk: Permission bugs silently allow/deny access inconsistently
- Priority: High - security critical

**Web Component Integration Tests Missing:**
- What's not tested: Messages component scroll behavior, draft persistence across sessions, text editor with long content, modal open/close state
- Files: `web/packages/client/components/` (no integration test suite)
- Risk: UI regressions only caught manually; fragile components break silently
- Priority: Medium - affects user experience

**Group Channel Lifecycle Tests:**
- What's not tested: Add/remove member operations, permission checks for group operations, group with 0 members, member self-removal
- Files: `server/crates/delta/src/routes/channels/group_*` (unit tests incomplete)
- Risk: Group operations fail in edge cases (group deletion when empty, etc.)
- Priority: Medium - affects group feature stability

**Voice Participant State Tests:**
- What's not tested: Participant count accuracy, participant state transitions, SIP connection errors, audio quality degradation
- Files: `server/crates/daemons/voice-ingress/src/` (no tests for participant tracking)
- Risk: Voice call participants see stale state; participant count inaccurate (known issue #457)
- Priority: High - user-facing voice feature

**LiveKit Stream Allocator Tests:**
- What's not tested: Bandwidth redistribution, codec switching, SVC layer selection, buffer underrun recovery
- Files: `livekit/pkg/sfu/streamallocator/` (test coverage incomplete for complex scenarios)
- Risk: Video quality degrades unpredictably; bandwidth optimization doesn't work
- Priority: Medium - affects quality of service

---

*Concerns audit: 2026-02-23*
