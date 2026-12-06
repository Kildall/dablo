# dablo changes the verdict table does not name

Task 2 of the foundation plan. Inputs: `scripts/refresh/delta-inventory.sh <server|web|desktop>` (all three runs, lockfiles, `CHANGELOG.md`, `**/locales/**` and `.github/` excluded) and the verdict table in `2026-12-05-upstream-refresh-design.md`. Every path the script prints appears in this file inside backticks, either under a verdict row or under **Unlisted**; `scripts/refresh/check-inventory.sh` proves it. A backticked entry ending in `/` covers every path beneath that prefix.

Dispositions: `carry` = correctness fix that still applies to upstream's code, re-apply as a small named commit; `config` = lives in dablo-owned `config/`, carries automatically; `ask` = the owner decides, with a proposed default.

## Read this first: the web base pin is too new

`WEB_BASE=32dae942` (2026-02-09) is not what dablo's web tree was snapshotted from. At the initial monorepo commit `6b00fcd3b` (2026-02-10) the web files match upstream as of about **2025-11-19** (`e40d30c94` and `0b898a056` give the smallest diff of any candidate; for example `Message.tsx` is byte-identical to upstream `7ff6b63eb` of 2025-11-08, and it lacks the January 2026 commits 'animate profile picture on hover' and 'prioritize displayname'). Diffing against `32dae942` therefore also reports upstream's own December to February changes as if dablo had made them (server-settings system-message channels, `Avatar` rework, `.mise` tasks, and so on). I kept `pins.env` as given so the script and its check match the brief, and handled it here: `git diff e40d30c94 main:web` was used to read what dablo really changed, and the paths the script reports that dablo did not touch are listed once, under **Web / not dablo changes (pin drift)**. The server and desktop bases look right (their diffs are small and every path traced to a dablo commit). **Recommendation:** change `WEB_BASE` to `e40d30c94` in `pins.env`; the check script then needs no change. I did not, because `pins.env` is the controller's file.

## Ask items for the owner

One message, not blocking later tasks. Each has a proposed default that the builder will follow if there is no answer.

| # | What | Proposed default |
|---|---|---|
| S3 | Local-dev config: `[api.smtp] host` changed from `localhost` to empty, which disables email verification in local dev. (`Revolt.toml`) | Propose: do not carry (upstream's maildev flow at `localhost:14025` is the documented dev setup). |
| S5 | Files dablo deleted when it replaced the build with one cargo-chef `Dockerfile` plus `docker-bake.hcl`: the legacy single-arch Dockerfile, the dev `compose.yml`, eight per-crate Dockerfiles and two build helper scripts. The verdict row names only the new Dockerfile and bake file, not these deletions. (`Dockerfile.useCurrentArch`, `compose.yml`, `crates/bonfire/Dockerfile`, ...) | Propose: delete them again after the import (nothing in `docker-bake.hcl` uses them). Alternative: keep upstream's, unused. Stays in dablo's `main` history either way. |
| W1 | After a successful sign-up, skips the 'check your email' step when email verification is off, or when the server is invite-only and an invite was used, and logs the new user straight in by passing email and password through router state to the login flow (`autoLogin`). The invite field itself is covered by the Sign-up form row. (`packages/client/components/auth/src/flows/FlowCreate.tsx`, `packages/client/components/auth/src/flows/FlowLogin.tsx`) | Depends on the server actually skipping verification for invited sign-ups (dablo's server did via the throwaway-authifier-invite trick, which the verdict removes). Passing a password through router state is also a smell. Propose: drop unless the owner wants invited users auto-logged-in; then re-verify against the native server flow. |
| W3 | Connected button group: adds a middle-segment `borderRadius: 0` variant, flattens the inner corner radii of the left/right segments to 0, and `outline: none` on the icon fill. Used by the call action bar. (`packages/client/components/ui/components/design/Button.tsx`) | Propose: drop; upstream 0.18.3's button group radii are a deliberate Material 3 choice and the rebuilt call UI uses upstream's bar. |
| W10 | Camera toggle: `toggleCamera()` returns `{success, error}` (permission_denied / no_device / unknown), the button shows error toasts, is disabled and tooltipped when the user lacks the `Video` permission (`videoPermission`), and switches `videocam`/`videocam_off`. Upstream 0.18.3 already has a camera button; these are the extras. The 'Coming soon' tooltips removed here belong to the Call UI rows. (`packages/client/components/rtc/state.tsx`, `packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx`) | Propose: carry the permission_denied / no_device toasts as a small series on upstream's camera button; drop the rest. |
| W11 | Voice/text panel hide toggles: two call-bar buttons ('Hide voice panel' / 'Hide text chat', guarded so one panel always stays visible) and a 'Show voice panel' videocam button in the channel header when the voice panel is hidden, backed by `LAYOUT_SECTIONS.VOICE_PANEL/TEXT_PANEL`. The split view row says upstream's collapse and fullscreen modes stay; it does not mention dablo's hide toggles. (`packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx`, `packages/client/src/interface/channels/ChannelHeader.tsx`) | Propose: drop; upstream's collapse mode covers 'get the call out of the way'. Keep only if the owner uses 'text only while in a call'. |
| W12 | Settings sidebar restructure beyond the Settings row: the 'Stoat' group (My Bots, Feedback) is gone from the sidebar and those two entries, plus a Source Code link, now live as buttons inside the Developer Options page; the Donate (ko-fi) entry and the Subscriptions group are removed. Subscriptions is the Stripe row; the Instance Admin group is the admin row. (`packages/client/components/app/interface/settings/UserSettings.tsx`, `packages/client/components/app/interface/settings/user/DeveloperOptions.tsx`, `packages/client/components/app/interface/settings/user/Advanced.tsx`) | Propose: keep My Bots and Feedback in upstream's sidebar position (bots are a normal user feature, hiding them behind a developer switch is a regression); drop Donate; the Source Code link is the owner's call. |
| W14 | Build knobs: `sourcemap: process.env.VITE_SOURCEMAP !== 'false'` (CI passes `VITE_SOURCEMAP`/`NODE_MEMORY` build args to dodge OOM, commits c60afc3b1, ea12c1859), script `build:prod` renamed `build:hosted` and `npm run` changed to `pnpm run`, root `packageManager` pnpm bumped to 10.23.0. The Stripe and noise-suppressor dependency edits in `packages/client/package.json` belong to their own rows. (`packages/client/vite.config.ts`, `packages/client/package.json`, `package.json`) | Propose: re-derive from upstream's Dockerfile and CI; carry the sourcemap switch only if the Docker build still OOMs. `CLAUDE.md` currently documents `build:hosted`, so it needs an owner decision either way. |
| W15 | A one-line empty HTML page committed at the web root with the title 'Test'. No code references it. (`test_index.html`) | Propose: drop (stray file). |
| W16 | dablo's own `NotificationSoundManager` (preload, play, context provider) and three sound files for join, leave and screen-share-start. Replaced by the Sounds row (take upstream's `SoundController`); listed here because the three mp3 files are new binary assets nothing else owns. (`packages/client/components/common/sounds.tsx`, `packages/client/public/sounds/screen-share-start.mp3`, `packages/client/public/sounds/voice-join.mp3`, ...) | Propose: do not carry the manager; ask whether upstream's bundled sounds are acceptable or dablo's three mp3 files should be added to upstream's sound set. |
| D4 | Flatpak permissions: adds `--socket=wayland`, `--filesystem=xdg-run/pipewire-0` (both already in upstream 1.6), plus talk-names `org.freedesktop.portal.Desktop` and `org.freedesktop.portal.ScreenCast`, and Flatpak `icon` path without extension. Other edits in this file are the selector preload build entry (Server selector row) and the repository owner (Auto-update row). (`forge.config.ts`) | Propose: take upstream's Flatpak block; carry the two portal talk-names only if Linux screen share is wanted and upstream's pipewire path does not cover it. |
| D5 | `npm start` runs `./start.sh`, a NixOS helper that locates a matching Electron in `/nix/store` before `electron-forge start`; the original command is kept as `start:forge`. (The version and repository edits in `package.json` are the Auto-update row.) (`start.sh`, `package.json`) | Propose: drop; developer convenience for one OS. |
| O1 | Native iOS app (a Revolt fork, 270 files, commit 35c5da3e8). Outside `server/`, `web/`, `desktop/`; the refresh plan never touches it. (`ios`) | Propose: leave exactly as is; confirm it should not be updated to upstream. |
| O2 | Native Android app ('Stoat for Android', 688 files, commit b33f46abb). Outside the three components; the refresh plan never touches it. (`android`) | Propose: leave exactly as is; confirm. |
| A-CFG | `config/Revolt.toml` sets `invite_only = false`. Today the fork gates invites on its own check, so the value is inert; with the verdict's native invite validation it is the switch that turns invites on. Check the live `/opt/stacks/dablo/Revolt.toml`. | Builder reads the live value and sets `config/` to match before the trial; if live is `false`, the trial would silently allow open sign-up, so I treat that as a stop-and-ask. |

## Server

### Server: Unlisted

- **S1** [`carry`] Adds `!crates/core/config/Revolt.toml` and `!crates/core/config/Revolt.test.toml` exceptions because the `Revolt.*.toml` ignore pattern hid files the crate needs to compile (commit 296829b4f).
  - Paths: `.gitignore`
  - Proposed: Only matters for dablo's own `git add` inside the subtree; harmless if upstream already tracks them.
- **S2** [`carry`] Local-dev config: `hosts.livekit.worldwide` pointed at `ws://local.revolt.chat:14706` (the gifbox port) instead of LiveKit's `7880`.
  - Paths: `Revolt.toml`
  - Proposed: Correctness fix for local dev; drop if v0.16.5 already says 7880.
- **S3** [`ask`] Local-dev config: `[api.smtp] host` changed from `localhost` to empty, which disables email verification in local dev.
  - Paths: `Revolt.toml`
  - Proposed: Propose: do not carry (upstream's maildev flow at `localhost:14025` is the documented dev setup).
- **S4** [`config`] Compiled-in defaults changed to `video_resolution = [3840, 2160]` and `video_aspect_ratio = [0.0, 0.0]` in both `new_user` and `default` limit tables.
  - Paths: `crates/core/config/Revolt.toml`
  - Proposed: `config/Revolt.toml` (dablo-owned) already sets both values for both tables, so the compiled-in change need not be carried. Builder should confirm both tables are set there.
- **S5** [`ask`] Files dablo deleted when it replaced the build with one cargo-chef `Dockerfile` plus `docker-bake.hcl`: the legacy single-arch Dockerfile, the dev `compose.yml`, eight per-crate Dockerfiles and two build helper scripts. The verdict row names only the new Dockerfile and bake file, not these deletions.
  - Paths: `Dockerfile.useCurrentArch`, `compose.yml`, `crates/bonfire/Dockerfile`, `crates/daemons/crond/Dockerfile`, `crates/daemons/pushd/Dockerfile`, `crates/daemons/voice-ingress/Dockerfile`, `crates/delta/Dockerfile`, `crates/services/autumn/Dockerfile`, `crates/services/gifbox/Dockerfile`, `crates/services/january/Dockerfile`, `scripts/build-image-layer.sh`, `scripts/publish-debug-image.sh`
  - Proposed: Propose: delete them again after the import (nothing in `docker-bake.hcl` uses them). Alternative: keep upstream's, unused. Stays in dablo's `main` history either way.

### Server: covered by verdict rows

**Settings, removals, build: Server image build (cargo-chef Dockerfile, docker-bake.hcl)**

- `Dockerfile`: cargo-chef rewrite, cross-compile, sccache removed
- `docker-bake.hcl`: bake file for multi-arch/multi-tag builds

**Settings, removals, build: Legacy component folder purge; Revolt URL cleanup (Drop)**

- `README.md`: removed the revite web-client instructions
- `docs/docs/developers/endpoints.md`: removed `app.revolt.chat` rows
- `docs/docs/developers/legacy-plugin-api.md`: deleted legacy plugin API page
- `docs/docs/developers/stoat-migration-guide.md`: removed legacy URL rows

**Settings, removals, build: BCP 47 locale fix, legacy app button, `voso_legacy` (Take upstream)**

- `Revolt.toml`: deleted the two `voso_legacy*` host lines
- `crates/core/config/Revolt.toml`: deleted `voso_legacy`, `voso_legacy_ws` and `voso_legacy_token`
- `crates/core/config/src/lib.rs`: removed `voso_legacy_token` field

**Registration invites, admin, login: Invite validation at sign-up**

- `crates/core/database/src/drivers/mod.rs`: the `auth_config.invite_only = false` override the verdict removes
- `crates/core/database/src/drivers/reference.rs`: reference-DB map for `registration_invites`
- `crates/core/database/src/models/mod.rs`: wires the `registration_invites` model module
- `crates/core/database/src/models/registration_invites/mod.rs`: model kept unchanged per the row
- `crates/core/database/src/models/registration_invites/model.rs`: `RegistrationInvite` and claim structs
- `crates/core/database/src/models/registration_invites/ops/mod.rs`: ops trait
- `crates/core/database/src/models/registration_invites/ops/mongodb.rs`: MongoDB ops (claim made atomic per the row)
- `crates/core/database/src/models/registration_invites/ops/reference.rs`: reference ops
- `crates/core/result/src/axum.rs`: `InvalidInvite` status mapping; upstream has typed `InvalidInvite`
- `crates/core/result/src/lib.rs`: dablo's own `InvalidInvite` variant
- `crates/core/result/src/rocket.rs`: `InvalidInvite` status mapping
- `crates/delta/src/routes/auth/create_account.rs`: dablo's replacement `/auth/account/create`; the verdict moves its rules into upstream's native route
- `crates/delta/src/routes/auth/mod.rs`: mounts the override and filters authifier's own create route out

**Voice engine: Voice token lifetime (dablo 6 h, upstream 10 s)**

- `crates/core/database/src/voice/voice_client.rs`: TTL 10 s changed to 6 h; take upstream's 10 s

**Registration invites, admin, login: Admin CLI (`cli.rs`)**

- `crates/delta/Cargo.toml`: adds `clap`
- `crates/delta/src/cli.rs`: promote/demote/list-admins and invite create/list/revoke
- `crates/delta/src/main.rs`: clap dispatch: `serve` (default) or `admin ...`

**Registration invites, admin, login: `/admin/invites` routes**

- `crates/delta/src/routes/admin/invite_create.rs`: POST
- `crates/delta/src/routes/admin/invite_delete.rs`: DELETE (verdict: soft-revoke)
- `crates/delta/src/routes/admin/invite_list.rs`: GET
- `crates/delta/src/routes/admin/mod.rs`: route module
- `crates/delta/src/routes/mod.rs`: mounts `/admin` and the `/auth` override

**Friends and social: Add Friend live preview + `GET /users/lookup` + rate-limit bucket**

- `crates/delta/src/routes/users/lookup_user.rs`: the lookup endpoint
- `crates/delta/src/routes/users/mod.rs`: route registration
- `crates/delta/src/util/ratelimits.rs`: `user_lookup` bucket of 10

**Settings, removals, build: Autumn absolute redirect URLs**

- `crates/services/autumn/src/api.rs`: two of the three redirect sites changed

## Web

### Web: Unlisted

- **W1** [`ask`] After a successful sign-up, skips the 'check your email' step when email verification is off, or when the server is invite-only and an invite was used, and logs the new user straight in by passing email and password through router state to the login flow (`autoLogin`). The invite field itself is covered by the Sign-up form row.
  - Paths: `packages/client/components/auth/src/flows/FlowCreate.tsx`, `packages/client/components/auth/src/flows/FlowLogin.tsx`
  - Proposed: Depends on the server actually skipping verification for invited sign-ups (dablo's server did via the throwaway-authifier-invite trick, which the verdict removes). Passing a password through router state is also a smell. Propose: drop unless the owner wants invited users auto-logged-in; then re-verify against the native server flow.
- **W2** [`carry`] A session result of `Disabled` throws a readable 'Your account has been disabled' error instead of calling `alert('Account is disabled, run special logic here.')` and returning silently (commit f632e5fe4). The MFA-cancel half of the same file is the Auth error messages row.
  - Paths: `packages/client/components/client/Controller.ts`
  - Proposed: Small correctness fix; check upstream 0.18.3 still has the `alert` TODO.
- **W3** [`ask`] Connected button group: adds a middle-segment `borderRadius: 0` variant, flattens the inner corner radii of the left/right segments to 0, and `outline: none` on the icon fill. Used by the call action bar.
  - Paths: `packages/client/components/ui/components/design/Button.tsx`
  - Proposed: Propose: drop; upstream 0.18.3's button group radii are a deliberate Material 3 choice and the rebuilt call UI uses upstream's bar.
- **W4** [`carry`] Message composer overflow fixes: `minWidth: 0` and `overflow: hidden` on the box and editor, `overflowX: hidden` on the CodeMirror content and `white-space: nowrap` on the placeholder, so a long line or long placeholder no longer widens the layout.
  - Paths: `packages/client/components/ui/components/features/messaging/composition/MessageBox.tsx`, `packages/client/components/ui/components/features/texteditor/TextEditor2.tsx`, `packages/client/components/ui/components/features/texteditor/codeMirrorTheme.ts`
  - Proposed: Verify the overflow still reproduces on 0.18.3 first; the fix is CSS-only.
- **W5** [`carry`] Voice-channel preview shows live camera and screen-share icons per participant (they were hard-coded `false`), and the camera icon uses the real Material Symbol name `videocam` instead of `camera_video` (commits dc7d0ad83, ec0a7476f, e49e9413f).
  - Paths: `packages/client/components/ui/components/features/voice/VoiceChannelPreview.tsx`, `packages/client/components/ui/components/features/voice/VoiceStatefulUserIcons.tsx`
  - Proposed: Check against upstream's `VoiceStatefulUserIcons.tsx` (the 'status icons' row says take upstream); carry only what is still wrong.
- **W6** [`carry`] The `floating` directive's `on()` effects were keyed on the whole `userCard`/`tooltip`/`contextMenu` objects, so every re-render re-attached event listeners; keyed on booleans instead (commit c7be62010).
  - Paths: `packages/client/components/ui/directives/floating.ts`
  - Proposed: Correctness/perf fix; re-apply if upstream's directive still has the object-keyed effects.
- **W7** [`carry`] Centres the initial loading spinner: `#root:has(> mdui-circular-progress)` flex rule in `styles.css` and a flex-centred wrapper around the in-app fallback spinner (commits 2be458ff, e00b7a9d, 4cf2087f). The `FriendNotificationsWorker` mount in `Interface.tsx` is the Friend request toasts row.
  - Paths: `packages/client/components/ui/styles.css`, `packages/client/src/Interface.tsx`
  - Proposed: Cosmetic; verify the spinner is still off-centre on 0.18.3.
- **W8** [`carry`] Bug fix: `preferredAudioOutputDevice` getter returned `preferredAudioInputDevice` (commit 64b83413f). The rest of this file is screen-share and RNNoise state owned by other rows.
  - Paths: `packages/client/components/state/stores/Voice.ts`
  - Proposed: Check upstream 0.18.3 `Voice.ts`; the Sounds row needs a correct output-device getter anyway.
- **W9** [`carry`] New helpers `isScreenShareSupported()` (getDisplayMedia exists) and `isSystemAudioCaptureSupported()` (Chromium on Windows/ChromeOS/Electron). The call bar disables the share button with a tooltip on unsupported browsers and the share dialog offers an audio checkbox only where system audio works.
  - Paths: `packages/client/components/rtc/utils.ts`
  - Proposed: Likely needed by the Screen share quality row's dialog; carry with it. Confirm upstream has no equivalent.
- **W10** [`ask`] Camera toggle: `toggleCamera()` returns `{success, error}` (permission_denied / no_device / unknown), the button shows error toasts, is disabled and tooltipped when the user lacks the `Video` permission (`videoPermission`), and switches `videocam`/`videocam_off`. Upstream 0.18.3 already has a camera button; these are the extras. The 'Coming soon' tooltips removed here belong to the Call UI rows.
  - Paths: `packages/client/components/rtc/state.tsx`, `packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx`
  - Proposed: Propose: carry the permission_denied / no_device toasts as a small series on upstream's camera button; drop the rest.
- **W11** [`ask`] Voice/text panel hide toggles: two call-bar buttons ('Hide voice panel' / 'Hide text chat', guarded so one panel always stays visible) and a 'Show voice panel' videocam button in the channel header when the voice panel is hidden, backed by `LAYOUT_SECTIONS.VOICE_PANEL/TEXT_PANEL`. The split view row says upstream's collapse and fullscreen modes stay; it does not mention dablo's hide toggles.
  - Paths: `packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx`, `packages/client/src/interface/channels/ChannelHeader.tsx`
  - Proposed: Propose: drop; upstream's collapse mode covers 'get the call out of the way'. Keep only if the owner uses 'text only while in a call'.
- **W12** [`ask`] Settings sidebar restructure beyond the Settings row: the 'Stoat' group (My Bots, Feedback) is gone from the sidebar and those two entries, plus a Source Code link, now live as buttons inside the Developer Options page; the Donate (ko-fi) entry and the Subscriptions group are removed. Subscriptions is the Stripe row; the Instance Admin group is the admin row.
  - Paths: `packages/client/components/app/interface/settings/UserSettings.tsx`, `packages/client/components/app/interface/settings/user/DeveloperOptions.tsx`, `packages/client/components/app/interface/settings/user/Advanced.tsx`
  - Proposed: Propose: keep My Bots and Feedback in upstream's sidebar position (bots are a normal user feature, hiding them behind a developer switch is a regression); drop Donate; the Source Code link is the owner's call.
- **W13** [`carry`] Global `window.native` / `desktopConfig` typings moved from `Native.tsx` into `types/types.d.ts`, `native` made optional (`window.native!` at call sites in `Titlebar.tsx`, `Native.tsx`, `UserSettings.tsx`) and extended with `setBadgeCount`, `flashFrame`, `getScreenSources`, `selectScreenSource`, `switchServer`.
  - Paths: `packages/client/types/types.d.ts`, `packages/client/components/app/interface/desktop/Titlebar.tsx`, `packages/client/components/app/interface/settings/user/Native.tsx`
  - Proposed: Type-only. Rides along with the desktop rows (badge count, flashFrame, picker, server selector); re-do against upstream's own `native` typings.
- **W14** [`ask`] Build knobs: `sourcemap: process.env.VITE_SOURCEMAP !== 'false'` (CI passes `VITE_SOURCEMAP`/`NODE_MEMORY` build args to dodge OOM, commits c60afc3b1, ea12c1859), script `build:prod` renamed `build:hosted` and `npm run` changed to `pnpm run`, root `packageManager` pnpm bumped to 10.23.0. The Stripe and noise-suppressor dependency edits in `packages/client/package.json` belong to their own rows.
  - Paths: `packages/client/vite.config.ts`, `packages/client/package.json`, `package.json`
  - Proposed: Propose: re-derive from upstream's Dockerfile and CI; carry the sourcemap switch only if the Docker build still OOMs. `CLAUDE.md` currently documents `build:hosted`, so it needs an owner decision either way.
- **W15** [`ask`] A one-line empty HTML page committed at the web root with the title 'Test'. No code references it.
  - Paths: `test_index.html`
  - Proposed: Propose: drop (stray file).
- **W16** [`ask`] dablo's own `NotificationSoundManager` (preload, play, context provider) and three sound files for join, leave and screen-share-start. Replaced by the Sounds row (take upstream's `SoundController`); listed here because the three mp3 files are new binary assets nothing else owns.
  - Paths: `packages/client/components/common/sounds.tsx`, `packages/client/public/sounds/screen-share-start.mp3`, `packages/client/public/sounds/voice-join.mp3`, `packages/client/public/sounds/voice-leave.mp3`
  - Proposed: Propose: do not carry the manager; ask whether upstream's bundled sounds are acceptable or dablo's three mp3 files should be added to upstream's sound set.

### Web: covered by verdict rows

**Settings, removals, build: Web image (Take upstream's Dockerfile + `docker/inject.js` + `env.ts`)**

- `.dockerignore`: dablo's image build file; upstream ships its own
- `.env.example`: compose env for dablo's Dockerfile targets
- `.gitignore`: `!.env.example*` so `.env.example-docker` is tracked
- `Dockerfile`: dablo's nginx-based Dockerfile, replaced by upstream's
- `README.md`: docs for the Docker build targets
- `conf/nginx.conf`: nginx config for the dablo image
- `docker-entrypoint.sh`: reads `/Revolt.toml` via `yq` and injects `window.__ENV__`; the verdict drops this in favour of env vars from the compose file
- `packages/client/.env.example`: comment-only edit
- `packages/client/.env.example-docker`: docker env example
- `packages/client/components/common/lib/env.ts`: runtime `window.__ENV__` lookup; replaced by upstream's `env.ts`

**Versioning: web version bump (0.0.14 to 0.0.15)**

- `.release-please-manifest.json`: do not carry; upstream's number applies
- `package.json`: version 0.0.15; see also unlisted W14

**Submodules note: `web/packages/client/assets` (supply dablo's branding assets)**

- `packages/client/assets`: gitlink to the private assets repo removed; nothing replaces it inside `web/`

**Settings, removals, build: Legacy component folder purge; Revolt URL cleanup (Drop)**

- `packages/client/components/app/interface/channels/text/DraftMessage.tsx`: legacy `Username` replaced by `ColouredText`
- `packages/client/components/app/interface/channels/text/Message.tsx`: legacy `Username` replaced by `ColouredText`
- `packages/client/components/app/interface/settings/channel/permissions/ChannelPermissionsEditor.tsx`: component alias migration (`Checkbox2`, `OverrideSwitch`)
- `packages/client/components/app/interface/settings/user/Feedback.tsx`: `CategoryButtonGroup` alias migration
- `packages/client/components/app/interface/settings/user/Language.tsx`: `CategoryButtonGroup`/`CategoryCollapse` alias migration
- `packages/client/components/app/interface/settings/user/Notifications.tsx`: alias migration
- `packages/client/components/app/interface/settings/user/Sessions.tsx`: alias migration
- `packages/client/components/app/interface/settings/user/Sync.tsx`: alias migration
- `packages/client/components/app/interface/settings/user/bots/MyBots.tsx`: alias migration
- `packages/client/components/auth/src/flows/Form.tsx`: `Checkbox2` to `Checkbox`
- `packages/client/components/markdown/plugins/anchors.tsx`: Revolt URLs removed from anchor whitelist
- `packages/client/components/markdown/sanitise.ts`: Revite issue link comment removed
- `packages/client/components/rtc/Demo.tsx`: deleted the 395-line RTC demo component; upstream keeps it
- `packages/client/components/ui/components/features/index.ts`: dropped `./legacy` re-export
- `packages/client/components/ui/components/features/legacy/ComboBox.tsx`: deleted
- `packages/client/components/ui/components/features/legacy/Form.tsx`: deleted
- `packages/client/components/ui/components/features/legacy/Input.tsx`: deleted
- `packages/client/components/ui/components/features/legacy/InputElement.tsx`: deleted
- `packages/client/components/ui/components/features/legacy/LegacyCheckbox.tsx`: deleted
- `packages/client/components/ui/components/features/legacy/Radio.tsx`: deleted
- `packages/client/components/ui/components/features/legacy/SegmentedButton.tsx`: deleted
- `packages/client/components/ui/components/features/legacy/Username.tsx`: deleted
- `packages/client/components/ui/components/features/legacy/index.ts`: deleted
- `packages/client/components/ui/components/features/messaging/elements/MessageReply.tsx`: `Username` to `ColouredText`
- `packages/client/components/ui/themes/LoadTheme.tsx`: legacy theme file rename
- `packages/client/components/ui/themes/legacyStyled.d.ts`: renamed to `styled.d.ts`
- `packages/client/components/ui/themes/legacyThemeGeneratorCode.ts`: renamed to `themeGeneratorCode.ts`
- `packages/client/components/ui/themes/styled.d.ts`: rename target
- `packages/client/components/ui/themes/themeGeneratorCode.ts`: rename target
- `packages/client/src/interface/Development.tsx`: alias migration
- `packages/client/src/interface/Discover.tsx`: reworded the 'revite themes' alert
- `packages/client/src/interface/Friends.tsx`: alias migration
- `packages/client/src/interface/channels/text/MemberSidebar.tsx`: `Username` to `ColouredText`

**Registration invites, admin, login: `/admin/invites` routes, Instance Admin settings page, create-invite modal**

- `packages/client/components/app/interface/settings/UserSettings.tsx`: Instance Admin group, `invite-codes` page
- `packages/client/components/app/interface/settings/admin/RegistrationInvites.tsx`: Instance Admin settings page
- `packages/client/components/modal/modals.tsx`: registers the create-invite modal
- `packages/client/components/modal/modals/CreateRegistrationInvite.tsx`: create-invite modal
- `packages/client/components/modal/types.ts`: `create_registration_invite` modal type
- `packages/client/components/ui/components/design/TextField.tsx`: `number`, `datetime-local` types and `helper` for the invite modal

**Settings, removals, build: Stripe deps and subscriptions UI (Remove)**

- `packages/client/components/app/interface/settings/UserSettings.tsx`: subscriptions group and `subscribe` page
- `packages/client/components/app/interface/settings/user/subscriptions/EditSubscription.tsx`: deleted
- `packages/client/components/app/interface/settings/user/subscriptions/EditSubscriptionJoinFlow.tsx`: deleted
- `packages/client/components/app/interface/settings/user/subscriptions/index.ts`: deleted
- `packages/client/package.json`: Stripe dependencies removed

**Settings, removals, build: Settings (Simplify)**

- `packages/client/components/app/interface/settings/UserSettings.tsx`: Developer Options entry (see unlisted W12)
- `packages/client/components/app/interface/settings/user/Advanced.tsx`: deleted; replaced by `DeveloperOptions.tsx` (see W12)
- `packages/client/components/app/interface/settings/user/DeveloperOptions.tsx`: developer-mode switch the verdict removes (see W12)
- `packages/client/components/app/interface/settings/user/appearance/AppearanceMenu.tsx`: Compact mode checkbox moved into Appearance (what the row asks for)
- `packages/client/components/state/stores/Settings.ts`: `advanced:developer_mode` and `resetAdvanced` (the row says no developer-mode switch)
- `packages/client/components/ui/components/design/Toggle.tsx`: MDUI switch used only by the developer-mode toggle
- `packages/client/components/ui/components/design/index.ts`: exports `Toggle`
- `packages/client/components/ui/web-components.d.ts`: `mdui-switch` typing for the Toggle

**Voice engine: Noise suppression (Take upstream's `VoiceProcessor`)**

- `packages/client/components/app/interface/settings/user/voice/VoiceProcessingOptions.tsx`: RNNoise toggle
- `packages/client/components/rtc/processors/RNNoiseProcessor.ts`: dablo's own processor; verdict takes upstream's
- `packages/client/components/rtc/state.tsx`: `toggleRNNoise`
- `packages/client/components/state/stores/Voice.ts`: `rnnoiseEnabled`
- `packages/client/package.json`: `@sapphi-red/web-noise-suppressor` dependency

**Settings, removals, build: Admin panel links, `advanced:admin_panel` (Remove)**

- `packages/client/components/app/menus/ChannelContextMenu.tsx`: Admin Panel button removed
- `packages/client/components/app/menus/MessageContextMenu.tsx`: Admin Panel button removed
- `packages/client/components/app/menus/ServerContextMenu.tsx`: Admin Panel button removed
- `packages/client/components/app/menus/UserContextMenu.tsx`: Admin Panel button removed
- `packages/client/components/state/stores/Settings.ts`: `advanced:admin_panel` removed

**Friends and social: Invite to Server submenu**

- `packages/client/components/app/menus/InviteToServerSubMenu.tsx`: new submenu
- `packages/client/components/app/menus/UserContextMenu.tsx`: Invite to Server entry

**Registration invites, admin, login: Sign-up form (Take upstream)**

- `packages/client/components/auth/src/flows/FlowCreate.tsx`: invite token field and `invite` in the request body (upstream sends the same field); auto-login half is unlisted W1
- `packages/client/components/auth/src/flows/Form.tsx`: `invite_token` field

**Friends and social: `/friends` as home; Home button**

- `packages/client/components/auth/src/flows/FlowHome.tsx`: redirect to `/friends`
- `packages/client/components/auth/src/flows/FlowLogin.tsx`: redirect to `/friends`
- `packages/client/src/index.tsx`: `/app` and `/*` redirect to `/friends`, `HomePage` removed
- `packages/client/src/interface/navigation/channels/HomeSidebar.tsx`: single Home button to `/friends`
- `packages/client/src/interface/navigation/servers/ServerList.tsx`: Home links to `/friends`

**Registration invites, admin, login: Auth error messages (Take upstream + patch)**

- `packages/client/components/auth/src/flows/FlowLogin.tsx`: ignore the cancelled-MFA error
- `packages/client/components/auth/src/flows/Form.tsx`: do not show cancelled errors
- `packages/client/components/client/Controller.ts`: MFA cancel throws `{cancelled: true}`
- `packages/client/components/i18n/errors.ts`: renamed to `errors.tsx`
- `packages/client/components/i18n/errors.tsx`: friendly messages for all auth error types

**Friends and social: Friend request toasts with Accept/Reject, OS notification**

- `packages/client/components/client/FriendNotificationsWorker.tsx`: toast + OS notification worker
- `packages/client/components/rtc/state.tsx`: mounts `ToastContainer`
- `packages/client/components/ui/components/design/Toast.tsx`: rich action toasts on the Snackbar-style toast system (verdict: build on upstream's Snackbar instead)
- `packages/client/components/ui/components/design/index.ts`: exports toast API
- `packages/client/src/Interface.tsx`: mounts `FriendNotificationsWorker`

**Friends and social: Desktop badge count**

- `packages/client/components/client/FriendNotificationsWorker.tsx`: pending requests in the badge count
- `packages/client/types/types.d.ts`: `setBadgeCount`

**Friends and social: `flashFrame` IPC**

- `packages/client/components/client/FriendNotificationsWorker.tsx`: calls `native.flashFrame`
- `packages/client/types/types.d.ts`: `flashFrame`

**Voice engine: Sounds (Take upstream's `SoundController`)**

- `packages/client/components/common/sounds.tsx`: dablo's sound manager; see unlisted W16
- `packages/client/components/rtc/state.tsx`: plays join/leave/share sounds
- `packages/client/src/index.tsx`: mounts `NotificationSoundContext`

**Settings, removals, build: BCP 47 locale fix, legacy app button, `voso_legacy` (Take upstream)**

- `packages/client/components/i18n/index.tsx`: BCP 47 tag passed to `i18n.activate`
- `packages/client/src/interface/navigation/channels/ServerSidebar.tsx`: legacy app button removed
- `packages/client/src/interface/navigation/servers/ServerList.tsx`: 'switch back to legacy app' removed

**Friends and social: Add Friend live preview + `GET /users/lookup` + rate-limit bucket**

- `packages/client/components/modal/modals/AddFriend.tsx`: split inputs, debounced preview, race handling (verdict: only when name and complete tag present)

**Voice engine: Auto-reconnect after disconnect**

- `packages/client/components/rtc/components/InRoom.tsx`: lets the RECONNECTING state through
- `packages/client/components/rtc/state.tsx`: reconnect loop, DisconnectReason handling

**Voice engine: Incremental audio subscriptions (Take upstream)**

- `packages/client/components/rtc/components/RoomAudioManager.tsx`: incremental subscriptions (take upstream, drop the two `console.info`)

**Call UI: On-tile screen share volume slider and mute; poor-connection icon**

- `packages/client/components/rtc/components/RoomAudioManager.tsx`: separate volume/mute path for screen-share audio
- `packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActiveRoom.tsx`: `ScreenShareAudioControls`, connection quality, tile context menu, speaking border (do not add the border to screen shares)

**Screen share: Per-share volume and mute storage**

- `packages/client/components/rtc/components/RoomAudioManager.tsx`: reads `getScreenShareVolume/Muted`
- `packages/client/components/state/stores/Voice.ts`: per-share volume and mute maps

**Screen share: Quality options**

- `packages/client/components/rtc/index.ts`: exports the presets
- `packages/client/components/rtc/screenSharePresets.ts`: preset table (1440p, 4K, 15/60 fps)
- `packages/client/components/rtc/state.tsx`: `toggleScreenshare` with presets
- `packages/client/components/state/stores/Voice.ts`: resolution and frame-rate preferences
- `packages/client/components/ui/components/features/voice/ElectronScreenPicker.tsx`: quality selectors
- `packages/client/components/ui/components/features/voice/ScreenShareDialog.tsx`: browser share dialog with quality selectors
- `packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx`: share button, dialogs, 'Change Quality'

**Voice engine: `adaptiveStream` + `dynacast`**

- `packages/client/components/rtc/state.tsx`: `adaptiveStream`, `dynacast`, `musicHighQuality` preset (do not carry the preset)

**Screen share: Change quality mid-share**

- `packages/client/components/rtc/state.tsx`: `restartScreenshare` (stop-and-restart; verdict wants live constraints instead)
- `packages/client/components/ui/components/features/voice/ScreenShareQualityPopover.tsx`: the live 'change quality' popover

**Screen share: Desktop picker**

- `packages/client/components/rtc/state.tsx`: `setLastElectronSourceId`, `selectScreenSource`
- `packages/client/components/ui/components/features/voice/ElectronScreenPicker.tsx`: picker modal with thumbnails
- `packages/client/types/types.d.ts`: `ScreenSource` type

**Call UI: Split view: call above chat, draggable divider, ratio persisted**

- `packages/client/components/state/stores/Layout.ts`: `panelSizes` store additions (carry as-is) and panel section ids
- `packages/client/components/ui/components/features/voice/callCard/VoiceCallCard.tsx`: exports and layout hooks for the split pane
- `packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActions.tsx`: compact bar inside the split pane
- `packages/client/components/ui/components/layout/SplitPanel.tsx`: carries over as-is, pointer events fix
- `packages/client/components/ui/components/layout/index.ts`: export
- `packages/client/src/interface/channels/text/TextChannel.tsx`: split view wiring (verdict: the Messages block is triplicated, do not reproduce)

**Call UI: `CallMessagesPanel` (Drop)**

- `packages/client/components/ui/components/features/voice/callCard/CallMessagesPanelSlot.tsx`: context slot that mounts the panel
- `packages/client/src/index.tsx`: mounts `CallMessagesPanelProvider`
- `packages/client/src/interface/channels/voice/CallMessagesPanel.tsx`: dead code, drop

**Call UI: Fit-all participant grid and compact tiles**

- `packages/client/components/ui/components/features/voice/callCard/VoiceCallCardActiveRoom.tsx`: fit-all grid and compact tiles (`:141-235` in the verdict)

**Friends and social: Friends empty state, Message quick action**

- `packages/client/src/interface/Friends.tsx`: empty state and Message quick action

**Friends and social: Group DM selection mode (Nothing to do)**

- `packages/client/src/interface/Friends.tsx`: group-DM selection mode was already deleted on `main`; the fake 'Start voice call' button is the one the row drops

### Web: vendored-package changes that belong to verdict rows

**Registration invites, admin, login: `/admin/invites` routes, Instance Admin settings page, create-invite modal**

- `packages/stoat.js/src/Client.ts`: `createRegistrationInvite`/`list`/`delete` using raw `fetch` (verdict: typed client in `src/lib/Client.ts`), `RegistrationInvite` type
- `packages/stoat.js/src/index.ts`: exports `RegistrationInvite`

**Friends and social: `userRelationshipChanged` SDK event**

- `packages/stoat.js/src/Client.ts`: event typing
- `packages/stoat.js/src/events/v1.ts`: emits `userRelationshipChanged`; do not carry the delete-user-on-None branch

**Friends and social: Add Friend live preview + `GET /users/lookup` + rate-limit bucket**

- `packages/stoat.js/src/collections/UserCollection.ts`: `lookupUser` method

**Voice engine: Shared `BoostAudioContext`**

- `packages/solid-livekit-components/src/audio/BoostAudioContext.ts`: new singleton; fix `setSinkId` before the context exists
- `packages/solid-livekit-components/src/components/participant/AudioTrack.tsx`: uses the shared context

**Voice engine: Connection quality hook**

- `packages/solid-livekit-components/src/signals/index.ts`: exports the hook
- `packages/solid-livekit-components/src/signals/useConnectionQualityIndicator.ts`: new hook

**Voice engine: Leak fixes in solid-livekit-components hooks**

- `packages/solid-livekit-components/src/signals/internal/useObservableState.ts`: `batch`/cleanup
- `packages/solid-livekit-components/src/signals/useIsMuted.ts`: subscription leak
- `packages/solid-livekit-components/src/signals/useMediaTrackBySourceOrName.ts`: `batch()` and leak
- `packages/solid-livekit-components/src/signals/useTracks.ts`: `batch` updates

### Web: vendored package, not carried forward

- `packages/stoat.js/`: whole-package addition (upstream has it as a separate repo/submodule). dablo's real edits are four files, listed above under their rows; everything else in the package is the unmodified SDK. Not carried forward; SDK additions move to `web/packages/client/src/lib`.
- `packages/stoat.js`: the gitlink at the pin that dablo replaced with the files above.
- `packages/js-lingui-solid/`: whole-package addition, **no dablo modifications** since the import. Not carried forward.
- `packages/js-lingui-solid`: gitlink dablo replaced with files.
- `packages/solid-livekit-components`: gitlink dablo replaced with files.
- `packages/solid-livekit-components/`: re-imported as its own subtree at `a67176d`. Only the eight files listed above carry dablo patches (confirmed with `git diff a67176da main:web/packages/solid-livekit-components`); every other path under the prefix is the unmodified package, plus formatting-only changes (`useConnectionStatus.ts`, `useIsSpeaking.ts`, `useMediaDevices.ts`) and an older `package.json`/`tsconfig.json`/workflows that are not dablo changes.

### Web: i18n catalogs (regenerated, not carried)

- `packages/client/components/i18n/catalogs/`: 69 `.po` files, each with the same ~1500-line extraction churn from dablo's strings (admin invites, split view, screen share, friend toasts, developer options, auth errors). They are derived output of `pnpm lingui extract`; after the features are re-implemented the catalogs are re-extracted. Not a dablo change in its own right. (The script excludes `**/locales/**`, which does not match this directory, so they appear in its output.)

### Web: not dablo changes (pin drift)

Reported against `WEB_BASE=32dae942` but identical to upstream at the real snapshot (`git diff e40d30c94 main:web` is empty for them). They are upstream changes between November 2025 and February 2026, not dablo's. Nothing to carry or ask.

- `.mise/config.toml`
- `.mise/tasks/build/_default`
- `.mise/tasks/build/check`
- `.mise/tasks/build/deps/_default`
- `.mise/tasks/build/deps/lingui`
- `.mise/tasks/build/deps/livekit`
- `.mise/tasks/build/deps/stoat-js`
- `.mise/tasks/build/prod`
- `.mise/tasks/dev`
- `.mise/tasks/format/_default`
- `.mise/tasks/format/fix`
- `.mise/tasks/install/assets`
- `.mise/tasks/install/deps`
- `.mise/tasks/install/frozen`
- `.mise/tasks/lingui/_default`
- `.mise/tasks/lingui/check`
- `.mise/tasks/lingui/compile`
- `.mise/tasks/lingui/extract`
- `.mise/tasks/lint/_default`
- `.mise/tasks/lint/fix`
- `.mise/tasks/mdbook/_default`
- `.mise/tasks/mdbook/build`
- `.mise/tasks/start`
- `.mise/tasks/test/e2e/_default`
- `.mise/tasks/test/e2e/install-deps`
- `.mise/tasks/test/e2e/show-report`
- `.prettierignore`
- `.prettierrc`
- `default.nix`
- `doc/book.toml`
- `git-town.toml`
- `packages/client/components/app/interface/settings/server/Overview.tsx`
- `packages/client/components/app/interface/settings/server/invites/ListServerInvites.tsx`
- `packages/client/components/app/interface/settings/user/bots/ViewBot.tsx`
- `packages/client/components/modal/modals/ReportContent.tsx`
- `packages/client/components/modal/modals/ResetBotToken.tsx`
- `packages/client/components/modal/modals/ServerInfo.tsx`
- `packages/client/components/state/stores/Theme.ts`
- `packages/client/components/ui/components/design/Avatar.tsx`
- `packages/client/components/ui/components/design/Dialog.tsx`
- `packages/client/components/ui/components/features/messaging/elements/Container.tsx`
- `packages/client/components/ui/components/features/texteditor/codeMirrorAutoCompleteSource.ts`
- `packages/client/lingui.config.ts`
- `packages/client/playwright.config.ts`
- `packages/client/vitest.config.ts`

## Desktop

### Desktop: Unlisted

- **D1** [`carry`] `await rpc.login(...)` inside the try block so a failed login actually reaches the `catch` and schedules a reconnect; unused `err` binding dropped.
  - Paths: `src/native/discordRpc.ts`
  - Proposed: Upstream 1.6 still has the un-awaited call (verified in `refs/upstream/desktop/v1.6.0`).
- **D2** [`carry`] Spellcheck honours the user's setting: `webPreferences.spellcheck` was hard-coded `true`; now `config.spellchecker`, and `setSpellCheckerEnabled` is applied to the per-server session as well. The rest of this file is the server-selector window rebuild.
  - Paths: `src/native/window.ts`
  - Proposed: Re-apply on upstream 1.6's `window.ts`.
- **D3** [`carry`] `updateElectronApp()` wrapped in try/catch so unpacked or non-Squirrel builds do not crash at start (the rest of the file is the server selector / auto-connect rebuild).
  - Paths: `src/main.ts`
  - Proposed: Check against the Auto-update source row's handling in 1.6.
- **D4** [`ask`] Flatpak permissions: adds `--socket=wayland`, `--filesystem=xdg-run/pipewire-0` (both already in upstream 1.6), plus talk-names `org.freedesktop.portal.Desktop` and `org.freedesktop.portal.ScreenCast`, and Flatpak `icon` path without extension. Other edits in this file are the selector preload build entry (Server selector row) and the repository owner (Auto-update row).
  - Paths: `forge.config.ts`
  - Proposed: Propose: take upstream's Flatpak block; carry the two portal talk-names only if Linux screen share is wanted and upstream's pipewire path does not cover it.
- **D5** [`ask`] `npm start` runs `./start.sh`, a NixOS helper that locates a matching Electron in `/nix/store` before `electron-forge start`; the original command is kept as `start:forge`. (The version and repository edits in `package.json` are the Auto-update row.)
  - Paths: `start.sh`, `package.json`
  - Proposed: Propose: drop; developer convenience for one OS.
- **D6** [`carry`] Upstream's `assets` is a git submodule (an unfetchable private repo). dablo replaced the gitlink with the files: app icons (`assets/desktop/*`), tray badge icons (`assets/desktop/badges/*`), web icons and wordmark (`assets/web/*`), user badge SVGs (`assets/badges/*`) and an `assets/README.md`.
  - Paths: `assets`
  - Proposed: Required for the desktop build to package. Files listed under the prefix `assets/` in the desktop section.

### Desktop: covered by verdict rows

**Desktop: Auto-update source, CI**

- `.release-please-manifest.json`: 1.1.12 to 1.1.13 version bump; see also Versioning
- `forge.config.ts`: update repository `Kildall/dablo`
- `package.json`: version 1.1.13 and `repository: Kildall/dablo`

**Desktop: Server selector, Switch Server, auto-connect, per-server session partitions, origin-locked navigation**

- `forge.config.ts`: builds `selectorPreload.ts`
- `src/config.d.ts`: `ServerEntry`, `ServerStoreSchema`, `ServerSelectorAPI` typings
- `src/main.ts`: boot sequence, auto-connect, origin-locked `will-navigate`
- `src/native/autoLaunch.ts`: uses `getActiveChatWindow()`
- `src/native/badges.ts`: uses `getActiveChatWindow()`
- `src/native/config.ts`: uses `getActiveChatWindow()`
- `src/native/serverManager.ts`: validation, CRUD, IPC
- `src/native/serverStore.ts`: persistent store
- `src/native/tray.ts`: 'Switch Server' tray item
- `src/native/window.ts`: selector window, per-server session partitions
- `src/selector/index.html`: selector UI
- `src/selectorPreload.ts`: selector preload
- `src/world/window.ts`: `switchServer`
- `vite.main.config.ts`: copies `selector/index.html` into the build

**Screen share (web + desktop): Desktop picker**

- `src/native/screenCapture.ts`: `getScreenSources` IPC with window thumbnails and sender-origin check
- `src/native/window.ts`: `setDisplayMediaRequestHandler` with pending source id
- `src/world/window.ts`: `getScreenSources`, `selectScreenSource`

**Desktop: Permission handlers**

- `src/native/window.ts`: permission request/check handlers (origin test in the request handler only)

**Friends and social: `flashFrame` IPC**

- `src/native/window.ts`: `flashFrame` handler
- `src/world/window.ts`: `flashFrame`

### Desktop: branding assets

- `assets` (the removed gitlink) and `assets/` (43 files added): see unlisted D6, disposition `carry`.

## Outside the three inventoried components

The script covers only `server/`, `web/` and `desktop/`. These dablo-owned areas also exist on `main`; recorded so nothing is silent.

- **O1** [`ask`] Native iOS app (a Revolt fork, 270 files, commit 35c5da3e8). Outside `server/`, `web/`, `desktop/`; the refresh plan never touches it. Paths: `ios`. Proposed: Propose: leave exactly as is; confirm it should not be updated to upstream.
- **O2** [`ask`] Native Android app ('Stoat for Android', 688 files, commit b33f46abb). Outside the three components; the refresh plan never touches it. Paths: `android`. Proposed: Propose: leave exactly as is; confirm.
- **O3** [`config`] dablo-owned glue (spec: 'stays and is updated'). `config/Revolt.toml` has `invite_only = false` under `[api.registration]`: today dablo's server ignores authifier's flag and gates on its own check, but with upstream's native invite handling in `create_account.rs` this key is the switch. If the live `/opt/stacks/dablo/Revolt.toml` also says false, invites would silently switch off after the refresh. Paths: `config`, `docker-compose.yml`, `push-images.sh`, `CLAUDE.md`, `.planning`, `.github (root workflows)`. Proposed: Carries automatically; builder must check the live value and `config/` before the trial. Raised in the ask list as A-CFG.
- **O4** [`config`] No dablo source changes since the initial import (only workflows). No snapshot commit exists, so the script cannot compare it. Paths: `livekit`. Proposed: Nothing to carry beyond the version pin.

