# Refresh 5: Desktop — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-add dablo's desktop keepers (server selector with per-server sessions, auto-connect, Switch Server, origin-locked navigation, permission handlers, picker thumbnails with a sender check, `flashFrame`, dablo's update source) on pristine for-desktop v1.6.0, and end with branch builds for Windows, macOS arm64 and Linux that passed unit tests and scripted checks. No release.

**Architecture:** Upstream keeps one window in `mainWindow`, and every upstream module (badges, config, deep links, tray) talks to it. dablo keeps that: the single window shows either the selector page or one chat server, described by a `WindowView`; switching servers creates the new window before destroying the old one, because a session partition and a preload are fixed at window creation. Everything that can be wrong (URL validation, store handling, permission and navigation decisions, picker payload and pick validation, flash and start-target decisions) lives in new Electron-free modules with `node:test` tests; upstream files get only the lines that wire those in. Version and update source are set without touching upstream's version files: CI injects the version at build time and `main.ts` names the update repo.

**Tech Stack:** Electron 44.6, electron-forge 7 (Vite plugin, Squirrel, ZIP), TypeScript 6, Node 26 (`node --test` with built-in type stripping, no new dependency in `desktop/`), pnpm 11, Playwright 1.65.2 (`_electron`), GitHub Actions, bats, bash, Docker on the Pi.

**Spec:** `docs/superpowers/specs/2026-12-05-upstream-refresh-design.md` (verdict rows "Desktop", "Screen share: Desktop picker", "Desktop badge count", "`flashFrame` IPC"; paragraphs "Desktop testing", "Desktop app", "Desktop auto-update", "Versions and tags"; "Owner answers"). `docs/superpowers/specs/2026-12-05-unlisted-changes.md` (owner decisions table; desktop items D1 to D6). Roadmap `docs/superpowers/plans/2026-12-05-upstream-refresh-roadmap.md` (plan 5 row, "Carried forward … Plan 5", "Live was cut over early"). Web side of the native bridge: plan 4 Task 5 (`2026-12-06-refresh-4-social-admin-settings.md`, `nativeBridge.ts` and "Contract handed to plan 5"), plan 3 Task "quality options" and its out-of-scope note (`2026-12-06-refresh-3-voice-screenshare.md`).

## Global Constraints

- Work only in `/Users/pedro/dablo-wt/p5` on branch `refresh/p5`; push only to `refresh/p5`. Never push to `main` or `upstream-refresh`.
- **No release.** Never create a tag, a GitHub release or a draft release. Never dispatch the `Desktop` workflow. Builds for testing come only from the workflow `Desktop: branch build` (Task 1), which has `contents: read` and no release job.
- Installed apps are dablo **1.1.13** and update from `Kildall/dablo` releases through `update.electronjs.org`. The built version must be numeric `MAJOR.MINOR.PATCH`, greater than `1.1.13`, and come from `scripts/desktop/version.sh`. Never edit `version` or `repository` in `desktop/package.json`, nor `desktop/.release-please-manifest.json`.
- **Upgrade compatibility with 1.1.13** (users must stay logged in after the update): Squirrel package name `Stoat`, executable `stoat-desktop.exe`, `productName` `stoat-desktop`, store file name `servers` (keys `servers`, `lastServerId`, `autoConnectServerId`), session partition `persist:server-<id>`, and the `server:*` IPC channel names all stay exactly as in 1.1.13.
- Inside `desktop/`: every change is a Conventional Commit named for the feature (`feat(desktop): …`, `fix(desktop): …`, `chore(desktop): …`), and every desktop path it creates, edits or deletes is listed in `scripts/refresh/desktop-keepers.txt` in the same commit. Prefer new files; each task lists the upstream files it may edit. No new dependency and no lockfile change in `desktop/`.
- Never edit anything under `web/`, `server/` or `livekit/`. Plans 3 and 4 own `web/` and are being built in parallel on `refresh/p3` and `refresh/p4`.
- Port keepers onto upstream's code. The old implementation is reference only: `git -C /Users/pedro/dablo show pre-refresh:desktop/<path>`. Do not paste old files over upstream files (the two new-file carry-overs are named in Tasks 2 and 4).
- No Node toolchain on the Mac mini. Unit tests, lint, typecheck, builds and the stub-server e2e are authoritative in CI. `bats -r tests` runs locally (`export PATH="/opt/homebrew/bin:$PATH"`).
- Tests run only in CI, so every red step is its own pushed commit (`test(desktop): …`, failing tests only) and every green step is the feature commit the task names. Never amend or force-push.
- `WATCH-CI` below means: `gh run watch "$(gh run list --branch refresh/p5 --workflow 'Desktop: branch build' --limit 1 --json databaseId -q '.[0].databaseId')" --exit-status`, expected exit 0 with every job green. A red run is work to do.
- Pi (`ssh dietpi@10.0.10.4`): read `~/docker/pi/CLAUDE.md` first; `scp` is broken (rsync or ssh pipes); no host-published ports; touch only the `dablo-test` stack. Take the lock before any deploy or run and release it right after, also on failure: take `ssh dietpi@10.0.10.4 'mkdir /opt/stacks/dablo-test/.lock-held && echo p5 > /opt/stacks/dablo-test/.lock-held/owner'`, release `ssh dietpi@10.0.10.4 'rm -rf /opt/stacks/dablo-test/.lock-held'`. The live stack and the Colima VM are off limits.
- Tests on the stack create uniquely named users (`uniqueSuffix()`, emails `@example.invalid`) and never read or change existing users or servers. No secret goes into git, logs or reports.
- `.github/workflows/*` and `teststack/*` are shared with three other branches: add files, keep edits to existing ones minimal. This plan edits only `.github/workflows/desktop.yml` among existing shared files.
- Every commit message ends with exactly:
  `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01EYk18HdLA8zWCEP2391xML`

## Review Focus

1. An existing 1.1.13 install has a `servers.json` that is corrupt or older than expected (not an array, entries missing `id` or `appUrl`, a non-http `appUrl`) → the app starts on the selector with the valid entries, never crashes and never loads a non-http URL. (Task 2, `serverStore.test.ts`)
2. A server's `/api/` answer names a hostile `app` (`javascript:`, `file:`), or the user types a non-http URL or one with credentials → rejected or replaced by the typed base URL. (Task 2, `serverManager.test.ts`)
3. Connect clicked twice, or Switch Server during a load → exactly one window afterwards and the app is still running on Windows and Linux (the old window must not be the last one closed). (Task 4, e2e)
4. An embedded cross-origin frame asks for microphone, screen capture, clipboard read or notifications, or sends a picker answer → denied; fullscreen from an embed still works. (Tasks 2 and 5, `policy.test.ts` and e2e)
5. Picker edge cases: answer index out of range or not a number, cancel, an empty source list, a second share request while the first picker is open → the request is rejected cleanly and the next share works. (Task 6, `screenPicker.test.ts` and e2e)

---

## File structure

Created inside `desktop/`:

| Path | Responsibility |
|---|---|
| `src/servers.d.ts` | Ambient types `ServerEntry`, `ServerStoreSchema`, `ServerSelectorAPI`, `WindowView` |
| `src/native/policy.ts`, `policy.test.ts` | Pure decisions: origins, permissions, navigation, trusted sender, flash, start target |
| `src/native/serverStore.ts`, `serverStore.test.ts` | Server list over a key-value interface; tolerant reads |
| `src/native/serverManager.ts`, `serverManager.test.ts` | URL normalisation, server validation, CRUD; all I/O injected |
| `src/native/screenPicker.ts`, `screenPicker.test.ts` | Picker payload with thumbnails; pick validation |
| `src/native/servers.ts` | Electron glue: store file, `server:*` IPC, connect, switch, start window |
| `src/selectorPreload.ts`, `src/selector/index.html` | Selector page and its preload |
| `assets/desktop/iconTemplate.png`, `assets/desktop/icon.icns` | Assets upstream's code expects from its private submodule |

Upstream files edited (each edit small, listed per task): `src/main.ts`, `src/native/window.ts`, `src/native/tray.ts`, `src/world/window.ts`, `src/native/discordRpc.ts`, `forge.config.ts`, `vite.main.config.ts`, `tsconfig.json`.

Created outside `desktop/`:

| Path | Responsibility |
|---|---|
| `.github/workflows/desktop-build.yml` | Reusable: unit tests, e2e build + stub e2e, shipped build + smoke, artifacts |
| `.github/workflows/desktop-branch.yml` | `Desktop: branch build`: calls the reusable workflow, read-only token, no release |
| `scripts/desktop/version.sh`, `scripts/desktop/release.env` | dablo desktop version from upstream's version and a build number |
| `scripts/desktop/smoke.sh` | Launch a shipped build and confirm its first page over the DevTools HTTP endpoint |
| `scripts/desktop/pi-e2e.sh` | Run the live specs on the Pi against the test stack |
| `scripts/refresh/desktop-keepers.txt` | Every desktop path dablo changes; the tree test's allow-list |
| `tests/ci/desktop-version.bats`, `desktop-workflow.bats`, `desktop-update-source.bats` | Guards for version, workflows and update source |
| `teststack/desktop-e2e/` (`package.json`, `playwright.config.ts`, `playwright.live.config.ts`, `lib/app.ts`, `lib/stub.ts`, `specs/*.spec.ts`, `live/*.spec.ts`) | Playwright-Electron harness: stub-server specs for CI, live specs for the Pi |

Modified outside `desktop/`: `.github/workflows/desktop.yml`, `tests/refresh/tree.bats`, the roadmap (Task 8).

---

### Task 1: Branch build, version script, baseline of pristine upstream

Nothing has built `desktop/` since the import. This task makes CI build it on four targets before any keeper lands, so later failures are attributable.

**Files:**
- Create: `.github/workflows/desktop-build.yml`, `.github/workflows/desktop-branch.yml`, `scripts/desktop/version.sh`, `scripts/desktop/release.env`, `scripts/refresh/desktop-keepers.txt`, `tests/ci/desktop-version.bats`, `tests/ci/desktop-workflow.bats`, `desktop/assets/desktop/iconTemplate.png`, `desktop/assets/desktop/icon.icns`
- Modify: `.github/workflows/desktop.yml`, `tests/refresh/tree.bats` (desktop test), `desktop/forge.config.ts` (the one `icon:` expression in `packagerConfig`)

**Interfaces:**
- Produces: `scripts/desktop/version.sh [upstream_version] [build]` prints `MAJOR.MINOR.(PATCH*100+BUILD)`. Defaults: `upstream_version` from `jq -r .version desktop/package.json`, `build` from `DABLO_DESKTOP_BUILD` in `scripts/desktop/release.env` (initial content: `DABLO_DESKTOP_BUILD=1` and `DABLO_DESKTOP_FLOOR=1.1.13`). Exit 1 with a message on stderr when `build` is not an integer 1 to 99, when the upstream version is not `N.N.N`, or when the result is not greater than the floor.
- Produces: `scripts/refresh/desktop-keepers.txt`: one path per line relative to `desktop/`, exact, `#` comments allowed, sorted. Paths under `assets/` are not listed (the tree test already allows that prefix).
- Produces: workflow `Desktop: branch build`, artifacts `desktop-linux`, `desktop-macos`, `desktop-windows` (shipped builds) and, from Task 3 on, `e2e-linux-arm64`.
- Produces: env for later steps in the build job: `DABLO_VERSION` (output of `version.sh`).

- [ ] **Step 1: Write the failing bats tests.**

```bash
# tests/ci/desktop-version.bats
@test "upstream 1.6.0 build 1 is 1.6.1" { run scripts/desktop/version.sh 1.6.0 1; [ "$status" -eq 0 ]; [ "$output" = "1.6.1" ]; }
@test "upstream 1.6.2 build 3 is 1.6.203" { run scripts/desktop/version.sh 1.6.2 3; [ "$output" = "1.6.203" ]; }
@test "a later upstream patch always sorts above every build of the earlier one" {
  [ "$(printf '%s\n' "$(scripts/desktop/version.sh 1.6.0 99)" "$(scripts/desktop/version.sh 1.6.1 1)" | sort -V | tail -1)" = "1.6.101" ]
}
@test "build 0, 100 and non-numbers are rejected" {
  for b in 0 100 x 1.5; do run scripts/desktop/version.sh 1.6.0 "$b"; [ "$status" -ne 0 ]; done
}
@test "a version that is not N.N.N is rejected" { run scripts/desktop/version.sh 1.6.0-rc1 1; [ "$status" -ne 0 ]; }
@test "a result at or below the installed 1.1.13 is rejected" { run scripts/desktop/version.sh 1.1.0 13; [ "$status" -ne 0 ]; }
@test "defaults read the tree and release.env and beat 1.1.13" {
  run scripts/desktop/version.sh; [ "$status" -eq 0 ]
  [ "$(printf '%s\n' 1.1.13 "$output" | sort -V | tail -1)" = "$output" ]; [ "$output" != "1.1.13" ]
}
```

`tests/ci/desktop-workflow.bats` (yq, same style as `tests/teststack/config.bats`), one test per line:
  - `desktop-branch.yml`: `.permissions.contents == "read"`; push branches are exactly `upstream-refresh` and `refresh/**`; no job has a step using `softprops/action-gh-release`; it calls `./.github/workflows/desktop-build.yml`.
  - `desktop.yml`: push branches are exactly `main`; job `release` has `if` containing `refs/heads/main`, `needs` the build job, `draft == true`; the release tag is built from `scripts/desktop/version.sh`, not from `desktop/package.json`; the artifact download uses `pattern: desktop-*`.
  - `desktop-build.yml`: no `contents: write` anywhere; no step whose `run` contains `pnpm run make` has `DABLO_E2E` in its `env`; no `actions/checkout` step sets `submodules`.

- [ ] **Step 2: Run** `bats tests/ci/desktop-version.bats tests/ci/desktop-workflow.bats`. Expected: all fail (files missing).

- [ ] **Step 3: Write `version.sh`, `release.env`.** Bash, `set -euo pipefail`, `jq` for the default.

- [ ] **Step 4: Write the workflows.**
  - `desktop-build.yml`: `on: workflow_call`. Job `build`, matrix (fail-fast false): `ubuntu-latest` (artifact `desktop-linux`, `desktop/out/make/zip/linux/**/*.zip`, targets `@electron-forge/maker-zip`), `macos-latest` (`desktop-macos`, `desktop/out/make/zip/darwin/**/*.zip`, zip), `windows-latest` (`desktop-windows`, `desktop/out/make/squirrel.windows/**/*` and `desktop/out/make/zip/win32/**/*.zip`, targets `@electron-forge/maker-squirrel,@electron-forge/maker-zip`). Steps: checkout; `actions/setup-node@v4` with `node-version: 26`; `pnpm/action-setup@v4` with `package_json_file: desktop/package.json`; `pnpm install --frozen-lockfile` in `desktop/`; **Set version** (shell bash): `v=$(scripts/desktop/version.sh)`, write `DABLO_VERSION=$v` to `$GITHUB_ENV`, then `cd desktop && npm pkg set version="$v"` (changes the runner's working copy only); **Make**: `pnpm run make --targets <targets>`; **Smoke** (Task 3 adds it); upload artifact (`retention-days: 30`, `if-no-files-found: error`). Flatpak is deliberately not a target: it needs `flatpak-builder` and Linux users install the zip, as with 1.1.13.
  - Job `lint` on `ubuntu-latest`: install, then `pnpm run lint` and `pnpm run fmt` in `desktop/` (what upstream's `.mise/tasks/lint` and `format` run).
  - `desktop-branch.yml`: `name: "Desktop: branch build"`; `on.push.branches: [upstream-refresh, "refresh/**"]` with `paths: ["desktop/**", "teststack/desktop-e2e/**", "scripts/desktop/**", ".github/workflows/desktop-*.yml"]`, plus `workflow_dispatch`; `permissions: contents: read`; concurrency group `desktop-branch-${{ github.ref }}` cancelling in progress; one job `uses: ./.github/workflows/desktop-build.yml`.
  - `desktop.yml`: replace its `build` job by a call to the reusable workflow; `release` job unchanged except: full checkout of `scripts/desktop` and `desktop/package.json`, version from `scripts/desktop/version.sh`, `download-artifact` with `pattern: desktop-*`. Keep `draft: true`, `make_latest: false`, the `main` guard and its comment.

- [ ] **Step 5: Assets.** `iconTemplate.png`: copy of `assets/desktop/icon.png` (1.1.13 used that image as the macOS tray template). `icon.icns`: built on the Mac from `assets/desktop/icon@3x.png` (512 px) with `sips` into an `.iconset` (16, 32, 128, 256, 512 and the `@2x` variants up to 512) and `iconutil -c icns`. In `forge.config.ts` set `packagerConfig.icon` to `` `${ASSET_DIR}/icon` `` on every platform (upstream's `icon.icon` is an Icon Composer bundle dablo does not have). Add `forge.config.ts` to `desktop-keepers.txt`.

- [ ] **Step 6: Tree test.** Replace the desktop test in `tests/refresh/tree.bats`:

```bash
@test "desktop differs from upstream only by assets and listed keepers" {
  run bash -c "git diff --name-only $DESKTOP_REF HEAD:desktop \
    | grep -v -E '^(\.gitmodules|assets(/|\$))' \
    | grep -v -x -F -f <(grep -v -E '^(#|\$)' scripts/refresh/desktop-keepers.txt)"
  [ -z "$output" ]
}
@test "the desktop keeper list has no stale entries" {
  while read -r p; do git diff --quiet "$DESKTOP_REF:$p" "HEAD:desktop/$p" 2>/dev/null && { echo "unchanged: $p"; false; }; done \
    < <(grep -v -E '^(#|$)' scripts/refresh/desktop-keepers.txt); true
}
```

- [ ] **Step 7: Run** `bats -r tests`. Expected: all pass (the `tests/refresh` suite needs the upstream refs, present in this clone).

- [ ] **Step 8: Commit and push** as two commits: `ci(desktop): branch build workflow and dablo version script` (workflows, scripts, tests) and `chore(desktop): add the icon assets upstream expects, use icns on macOS`. `WATCH-CI`. Expected: `lint` and all three `build` jobs green, three `desktop-*` artifacts, the Windows artifact contains `RELEASES`, `Stoat-1.6.1-full.nupkg` and `stoat-desktop-setup.exe`.
  If pristine upstream fails to build, lint or format for a reason other than the two missing assets: fix only in the workflow (for example an install flag upstream's own CI uses, `pnpm ci -F stoat-desktop`) and report the cause; do not edit other upstream files in this task.

---

### Task 2: Pure modules and their unit tests

**Files:**
- Create: `desktop/src/servers.d.ts`, `desktop/src/native/policy.ts`, `policy.test.ts`, `serverStore.ts`, `serverStore.test.ts`, `serverManager.ts`, `serverManager.test.ts`, `screenPicker.ts`, `screenPicker.test.ts`
- Modify: `desktop/tsconfig.json` (add `"allowImportingTsExtensions": true`), `.github/workflows/desktop-build.yml` (job `unit`)

No file in this task imports `electron`, `electron-store` or anything outside `node:` builtins; tests import with the `.ts` extension. No enums, parameter properties or namespaces (Node strips types, it does not transform). `serverStore.ts` and `serverManager.ts` are ports of the 1.1.13 files of the same name with I/O injected; their public method names stay.

**Interfaces (all produced here, consumed by Tasks 4 to 7):**

```ts
// src/servers.d.ts (ambient)
declare interface ServerEntry { id: string; label: string; baseUrl: string; appUrl: string; serverVersion: string; addedAt: string; lastConnectedAt?: string; hasSession: boolean }
declare interface ServerStoreSchema { servers: ServerEntry[]; lastServerId: string | null; autoConnectServerId: string | null; switchHintShown?: boolean }
declare interface ServerSelectorAPI { /* as 1.1.13's src/config.d.ts, plus */ platform: string; minimise(): void; maximise(): void; close(): void }
declare type WindowView = { kind: "selector"; error?: string } | { kind: "chat"; url: string; partition?: string };

// src/native/policy.ts
export function originOf(url: string | null | undefined): string | null;            // http/https origin, else null; never throws
export const GRANTED_PERMISSIONS: readonly string[];                                // media, display-capture, mediaKeySystem, notifications, clipboard-read, clipboard-sanitized-write, speaker-selection
export function decidePermission(q: { permission: string; topOrigin: string | null; requestingOrigin: string | null; activeOrigin: string | null }): boolean;
export function allowNavigation(targetUrl: string, activeOrigin: string | null): boolean;
export function isTrustedSender(frameUrl: string | null | undefined, isMainFrame: boolean, activeOrigin: string | null): boolean;
export function isSelectorSender(frameUrl: string | null | undefined, selectorFileUrl: string): boolean;  // same file: URL ignoring query and hash
export function flashAction(flash: unknown, focused: boolean): "start" | "stop" | "none";
export type StartTarget = { kind: "forced"; url: string } | { kind: "server"; server: ServerEntry; probe: boolean } | { kind: "selector" };
export function resolveStartTarget(i: { forced: string | null; current: ServerEntry | null; autoConnect: ServerEntry | null }): StartTarget;

// src/native/serverStore.ts
export interface KeyValue { get(key: string): unknown; set(key: string, value: unknown): void }
export const SERVER_STORE_NAME = "servers";
export const SERVER_STORE_DEFAULTS: ServerStoreSchema;
export function partitionFor(id: string): string;                                   // `persist:server-${id}`
export class ServerStore { constructor(kv: KeyValue);
  getServers(): ServerEntry[]; addServer(e: ServerEntry): void; removeServer(id: string): void; updateServer(id: string, p: Partial<ServerEntry>): void;
  getLastServerId(): string | null; setLastServerId(id: string | null): void;
  getAutoConnectServerId(): string | null; setAutoConnectServerId(id: string | null): void;
  getSwitchHintShown(): boolean; setSwitchHintShown(): void }

// src/native/serverManager.ts
export type ServerManagerDeps = { fetch(url: string, init: { signal: AbortSignal }): Promise<{ ok: boolean; json(): Promise<unknown> }>;
  clearServerData(id: string): Promise<void>; newId(): string; now(): Date; timeoutMs?: number /* default 10000 */ };
export class ServerManager { constructor(store: ServerStore, deps: ServerManagerDeps);
  validateServer(url: string): Promise<{ baseUrl: string; appUrl: string; serverVersion: string; label: string }>;
  addServer(url: string): Promise<ServerEntry>; removeServer(id: string): Promise<void>; listServers(): ServerEntry[];
  getAutoConnectServer(): ServerEntry | null; setAutoConnect(id: string | null): void;
  markConnected(id: string): ServerEntry;                                           // sets lastConnectedAt and lastServerId; throws SERVER_NOT_FOUND
  isReachable(server: ServerEntry, timeoutMs?: number /* default 5000 */): Promise<boolean> }  // GET `${baseUrl}/api/`, ok within the timeout

// src/native/screenPicker.ts
export type ImageLike = { isEmpty(): boolean; getAspectRatio(): number; resize(o: { width?: number; height?: number }): ImageLike; toDataURL(): string };
export type PickerSource = { idx: number; name: string; isFullScreen: boolean; image?: string; thumbnail?: string };
export const THUMBNAIL_SIZE: { width: 320; height: 180 };
export function toPickerSources(sources: { id: string; name: string; appIcon?: ImageLike | null; thumbnail?: ImageLike | null }[]): PickerSource[];
export function resolvePick(idx: unknown, audio: unknown, count: number): { idx: number; audio: boolean } | null;
```

Rules the signatures do not fix:
- Errors are `new Error(<code>)` with code one of `INVALID_URL`, `DUPLICATE_URL`, `TIMEOUT`, `NETWORK_ERROR`, `INVALID_RESPONSE`, `INVALID_INPUT`, `SERVER_NOT_FOUND` (the selector matches on these substrings; the first is new).
- URL normalisation: trim; an explicit scheme other than `http`/`https` → `INVALID_URL`; no scheme → prefix `https://`; credentials in the URL → `INVALID_URL`; strip trailing slashes. Duplicate test is by lower-cased origin. Validation is 1.1.13's: `GET <base>/api/`, on a network error or non-ok answer fall back to `GET <base>/`; the JSON must have a non-empty string `revolt`, a `ws` that parses as a URL, and an object `features`. `appUrl` is `data.app` only when `originOf(data.app)` is not null, else `baseUrl`. `label` is the hostname.
- `ServerStore.getServers()` returns `[]` when the stored value is not an array and drops entries that lack a string `id`, or whose `originOf(appUrl)` or `originOf(baseUrl)` is null. Id getters return `null` for non-strings.
- `decidePermission`: false when `activeOrigin` is null or `topOrigin !== activeOrigin`; `fullscreen` is then true for any requesting origin; a permission in `GRANTED_PERMISSIONS` is true only when `requestingOrigin === activeOrigin`; everything else false. `notifications` and the two clipboard permissions are in the list because upstream's web client uses them and upstream's shell (no handlers) grants them; 1.1.13 omitted them from its check handler.
- `allowNavigation`: true only when `activeOrigin` is not null and equals `originOf(targetUrl)`. No `file:` exception.
- `flashAction`: `flash === false` → `"stop"`; otherwise `"none"` when focused, `"start"` when not.
- `resolveStartTarget`: forced URL wins; else `current` (probe false); else `autoConnect` (probe true); else selector.
- `toPickerSources`: `idx` is the array index; `isFullScreen` is `id.startsWith("screen")`; `thumbnail` is the data URL when the image exists and is not empty; `image` is the app icon scaled so its longer side is 256 (use the value `resize` returns; upstream discards it) and, when there is no icon, the thumbnail.
- `resolvePick`: an integer `idx` with `0 <= idx < count` → `{ idx, audio: audio === true }`; anything else → `null`.

- [ ] **Step 1: Write the failing tests** (`node:test` + `node:assert/strict`). Minimum cases, exact values:

```ts
// policy.test.ts
const A = "https://dablo.kildall.ar";
test("originOf", () => { assert.equal(originOf("https://dablo.kildall.ar/app?x#y"), A); for (const u of ["file:///etc/passwd", "javascript:alert(1)", "", null, undefined, "nonsense"]) assert.equal(originOf(u), null); });
test("own page gets media, capture, notifications, clipboard", () => { for (const p of ["media", "display-capture", "notifications", "clipboard-read", "clipboard-sanitized-write", "mediaKeySystem", "speaker-selection"]) assert.equal(decidePermission({ permission: p, topOrigin: A, requestingOrigin: A, activeOrigin: A }), true); });
test("embedded frame gets fullscreen and nothing else", () => { const q = { topOrigin: A, requestingOrigin: "https://www.youtube.com", activeOrigin: A };
  assert.equal(decidePermission({ ...q, permission: "fullscreen" }), true); for (const p of ["media", "display-capture", "notifications", "clipboard-read"]) assert.equal(decidePermission({ ...q, permission: p }), false); });
test("unknown permissions, other top pages and the selector get nothing", () => {
  assert.equal(decidePermission({ permission: "geolocation", topOrigin: A, requestingOrigin: A, activeOrigin: A }), false);
  assert.equal(decidePermission({ permission: "media", topOrigin: "https://evil.example", requestingOrigin: "https://evil.example", activeOrigin: A }), false);
  assert.equal(decidePermission({ permission: "media", topOrigin: null, requestingOrigin: null, activeOrigin: null }), false); });
test("navigation stays on the active origin", () => { assert.equal(allowNavigation(A + "/login", A), true);
  for (const u of ["https://evil.example/", "file:///etc/passwd", "http://dablo.kildall.ar/", "javascript:1", "x"]) assert.equal(allowNavigation(u, A), false);
  assert.equal(allowNavigation("file:///app/selector/index.html", null), false); });
test("trusted sender is the main frame on the active origin", () => { assert.equal(isTrustedSender(A + "/app", true, A), true); assert.equal(isTrustedSender(A + "/app", false, A), false);
  assert.equal(isTrustedSender("https://evil.example/", true, A), false); assert.equal(isTrustedSender(undefined, true, A), false); assert.equal(isTrustedSender(A, true, null), false); });
test("selector sender", () => { const s = "file:///opt/app/.vite/build/selector/index.html"; assert.equal(isSelectorSender(s + "?error=x", s), true); assert.equal(isSelectorSender("file:///etc/passwd", s), false); assert.equal(isSelectorSender(A, s), false); });
test("flashAction", () => { assert.equal(flashAction(true, false), "start"); assert.equal(flashAction(undefined, false), "start"); assert.equal(flashAction(true, true), "none"); assert.equal(flashAction(false, false), "stop"); assert.equal(flashAction(false, true), "stop"); });
test("start target order", () => { const s = { id: "1" } as ServerEntry, t = { id: "2" } as ServerEntry;
  assert.deepEqual(resolveStartTarget({ forced: "http://x", current: s, autoConnect: t }), { kind: "forced", url: "http://x" });
  assert.deepEqual(resolveStartTarget({ forced: null, current: s, autoConnect: t }), { kind: "server", server: s, probe: false });
  assert.deepEqual(resolveStartTarget({ forced: null, current: null, autoConnect: t }), { kind: "server", server: t, probe: true });
  assert.deepEqual(resolveStartTarget({ forced: null, current: null, autoConnect: null }), { kind: "selector" }); });
```

  `serverStore.test.ts` (a `Map`-backed `KeyValue`): names `SERVER_STORE_NAME === "servers"` and `partitionFor("abc") === "persist:server-abc"`; add/update/remove round trip; a 1.1.13 fixture (`{ servers: [{ id, label, baseUrl: "https://dablo.kildall.ar", appUrl: "https://dablo.kildall.ar", serverVersion: "0.11.0", addedAt, hasSession: false }], lastServerId: id, autoConnectServerId: id }`) reads back unchanged; `servers: "garbage"` → `[]`; entries `{}`, `{ id: 5 }`, `{ id: "x", baseUrl: "https://a", appUrl: "file:///x" }` are dropped while a valid neighbour survives; `lastServerId: 7` → `null`; `getSwitchHintShown()` false then true after `setSwitchHintShown()`.

  `serverManager.test.ts` (fake `fetch` keyed by URL, recording calls): `validateServer(" dablo.kildall.ar/ ")` → `baseUrl "https://dablo.kildall.ar"`, label `dablo.kildall.ar`, `serverVersion` from `revolt`; `app: "https://app.example"` is used, `app: "javascript:alert(1)"` and a missing `app` fall back to `baseUrl`; `file:///etc/passwd`, `javascript:alert(1)`, `ftp://x`, `https://user:pw@host` → `INVALID_URL` with zero fetch calls; same origin in different case → `DUPLICATE_URL`; `/api/` 404 then `/` ok is accepted; both failing → `NETWORK_ERROR`; a fetch that rejects with `name: "AbortError"` → `TIMEOUT`; a never-resolving fetch with `timeoutMs: 20` → `TIMEOUT`; JSON without `revolt`, with `ws: "nope"`, or with `features: null` → `INVALID_RESPONSE`; `addServer` stores `{ id: newId(), addedAt: now().toISOString(), hasSession: false }`; `removeServer` clears `lastServerId` and `autoConnectServerId` when they point at it and calls `clearServerData(id)` once; `setAutoConnect("missing")` → `SERVER_NOT_FOUND`; `getAutoConnectServer()` clears a stale id and returns null; `markConnected` sets both fields; `isReachable` true on ok, false on reject, on non-ok and on timeout.

  `screenPicker.test.ts` (fake `ImageLike` recording `resize` arguments): window with icon and thumbnail → `image` is the resized icon's data URL (`resize` called with `{ width: 256 }` for a wide icon, `{ height: 256 }` otherwise), `thumbnail` set; screen without icon → `image === thumbnail`; empty thumbnail → no `thumbnail` key; `isFullScreen` for `screen:0:0` true and `window:1:0` false; `idx` values `0..n-1`; `resolvePick(1, true, 3)` → `{ idx: 1, audio: true }`; `resolvePick(0, "yes", 1)` → audio false; `-1`, `3` with count 3, `1.5`, `"1"`, `NaN`, `undefined` → `null`; count 0 → `null`.

- [ ] **Step 2: Add CI job `unit`** to `desktop-build.yml`: matrix `ubuntu-latest`, `windows-latest`, `macos-latest`; setup as the build job; run in `desktop/`: `node --test "src/**/*.test.ts"`; on `ubuntu-latest` also `pnpm exec tsc --noEmit -p .`. The `build` job gets `needs: unit`. Push; `WATCH-CI`. Expected: `unit` red with module-not-found on all three systems.
  If `tsc` reports errors in untouched upstream files, do not fix them: restrict that step to the dablo files with a second tsconfig `desktop/tsconfig.dablo.json` (extends the main one, `include` the files this plan creates) and record it in the report.

- [ ] **Step 3: Implement the four modules and `servers.d.ts`.**

- [ ] **Step 4: Push; `WATCH-CI`.** Expected: `unit` green on three systems, `lint` green.

- [ ] **Step 5: Commit** `feat(desktop): pure policy, server store, server manager and picker modules` (keeper list: the new files and `tsconfig.json`).

---

### Task 3: Electron e2e harness and shipped-build smoke test

Playwright attaches to Electron's main process through the Node inspector, which upstream's fuses disable. The harness therefore runs against a second packaging of the same code with that one fuse on; the shipped build keeps upstream's fuses and gets a smaller check.

**Files:**
- Create: `teststack/desktop-e2e/package.json` (devDependencies exactly `@playwright/test` `1.65.2`, `@types/node` `24.19.4`, `typescript` `5.9.3`; no lockfile), `playwright.config.ts` (testDir `specs`, workers 1, retries 0, `forbidOnly`, timeout 60 s, list + html reporters, trace on failure), `lib/app.ts`, `lib/stub.ts`, `specs/baseline.spec.ts`, `.gitignore` (`node_modules`, `test-results`, `playwright-report`, `.e2e-lib`); `scripts/desktop/smoke.sh`
- Modify: `desktop/forge.config.ts` (one fuse line), `.github/workflows/desktop-build.yml`

**Interfaces:**
- Produces (`lib/stub.ts`): `startStub(opts?: { app?: string; revolt?: string }): Promise<Stub>` where `Stub = { url: string; origin: string; requests: string[]; close(): Promise<void> }`. An `http` server on `127.0.0.1`, random port. `GET /api/` and `GET /api` → `{ revolt: "0.16.5", features: {}, ws: "ws://127.0.0.1:<port>/ws", app: <opts.app ?? url> }`. `GET /frame` → a page that reports to its parent, by `postMessage`, `Notification.permission` and the outcome of `navigator.mediaDevices.getUserMedia({ audio: true })`. Any other path → an HTML page titled `stub chat <port>` with `<a id="away" href="https://example.invalid/">`, a button `#share` that calls `navigator.mediaDevices.getDisplayMedia({ video: true })` and stores `"ok:<video track count>"` or `"err:<name>"` in `window.__share`, and, when the query has `?embed=<origin>`, an `<iframe src="<origin>/frame">` whose message is stored in `window.__frame`.
- Produces (`lib/app.ts`): `launchApp(opts?: { userDataDir?: string; args?: string[] }): Promise<{ app: ElectronApplication; userDataDir: string }>` (executable from `DESKTOP_APP`; always passes `--user-data-dir=<dir>` (a fresh temp dir unless given) and the space-separated `DESKTOP_EXTRA_ARGS`); `windowAt(app: ElectronApplication, match: RegExp, timeoutMs = 30_000): Promise<Page>` (the open window whose URL matches, polling `app.windows()`); `stubOpenExternal(app): Promise<void>` (replaces `shell.openExternal` in the main process with a recorder at `globalThis.__opened`); `closeApp(app): Promise<void>`.
- Produces: env contract `DESKTOP_APP`, `DESKTOP_EXTRA_ARGS`, `DESKTOP_EXPECT_VERSION`.
- Produces: `scripts/desktop/smoke.sh <executable> <url-regex> [app args…]`: starts the executable with `--remote-debugging-port=<free port> --user-data-dir=<temp>` plus the given args, polls `http://127.0.0.1:<port>/json/list` (curl + jq) up to 60 s for a page target whose `url` matches, prints `SMOKE PASS <url>` and exits 0, else prints the targets seen and exits 1. Always terminates the process tree it started (`taskkill //F //T` on Windows) and removes the temp dir. Must work in Git Bash on `windows-latest` and in macOS's bash 3.2.

- [ ] **Step 1: Write `specs/baseline.spec.ts`** against pristine behaviour (still true after later tasks):

```ts
test("--force-server loads that server with the native bridge", async () => {
  const stub = await startStub(); const { app } = await launchApp({ args: [`--force-server=${stub.url}`] });
  const page = await windowAt(app, new RegExp("^" + stub.origin));
  await expect(page).toHaveTitle(/stub chat/);
  const keys = await page.evaluate(() => Object.keys((window as any).native));
  for (const k of ["versions", "minimise", "maximise", "close", "setBadgeCount", "onceScreenPicker", "screenPickerCallback"]) expect(keys).toContain(k);
  expect(await page.evaluate(() => (window as any).native.versions.desktop())).toBe(process.env.DESKTOP_EXPECT_VERSION);
  await closeApp(app); await stub.close();
});
test("links to other sites open outside the app, not in it", async () => {
  // after stubOpenExternal(app): window.open("https://example.invalid/") on the page, then click #away
  // expect: app.windows().length === 1, page URL still starts with stub.origin,
  //         main-process globalThis.__opened deep-equals ["https://example.invalid/"] (from the window.open call)
});
```

- [ ] **Step 2: Fuse switch.** In `forge.config.ts`: `[FuseV1Options.EnableNodeCliInspectArguments]: process.env.DABLO_E2E === "1"`.

- [ ] **Step 3: Extend the `build` job**, between "Set version" and "Make":
  - **Package for e2e**: `pnpm run package` with `env: DABLO_E2E: "1"`.
  - **E2E**: in `teststack/desktop-e2e`: `npm install --no-audit --no-fund --no-package-lock`, then `npx playwright test` with `DESKTOP_APP` set to the packaged executable (`desktop/out/Stoat-linux-x64/stoat-desktop`, `desktop/out/Stoat-darwin-arm64/Stoat.app/Contents/MacOS/stoat-desktop`, `desktop\out\Stoat-win32-x64\stoat-desktop.exe`; take the real names from the Task 1 run), `DESKTOP_EXPECT_VERSION: ${{ env.DABLO_VERSION }}`, and on Linux `DESKTOP_EXTRA_ARGS: --no-sandbox` under `xvfb-run -a`. Upload `teststack/desktop-e2e/playwright-report` and `test-results` as `e2e-report-<os>` with `if: always()`, 7 days.
  - Add matrix entry `ubuntu-24.04-arm` with `e2e_only: true`: it stops after E2E and uploads `desktop/out/Stoat-linux-arm64` as a tarball artifact `e2e-linux-arm64` (7 days). This is the build the Pi runs in Task 8; it is not a release asset.
  - After "Make" (which repackages without `DABLO_E2E`): **Fuse check**: `npx --yes @electron/fuses read --app <packaged executable or .app>` must report `EnableNodeCliInspectArguments` disabled (grep; fail otherwise). **Smoke**: start `python3 -m http.server <free port>` in an empty temp dir, then `scripts/desktop/smoke.sh <packaged executable> '^http://127\.0\.0\.1:<port>/' --force-server=http://127.0.0.1:<port>/` (Linux: also `--no-sandbox`, under `xvfb-run -a`). Task 4 changes this smoke to expect the selector.

- [ ] **Step 4: Push; `WATCH-CI`.** Expected: baseline spec green on Linux x64, Linux arm64, macOS and Windows; fuse check and smoke green on the three shipped builds.
  Fallbacks, each a recorded ruling: if Playwright cannot attach to the packaged app even with the fuse on, switch `lib/app.ts` to spawn the app with `--remote-debugging-port` and `chromium.connectOverCDP` (renderer pages only; `stubOpenExternal` then becomes an assertion on window count and URL). If `--remote-debugging-port` is ignored by the shipped build, reduce `smoke.sh` to "process still alive after 20 s and exits on signal".

- [ ] **Step 5: Commit** `test(desktop): Playwright-Electron harness with a stub server, shipped-build smoke test` and `chore(desktop): let an e2e build enable the inspector fuse` (keeper list unchanged: `forge.config.ts` is already on it).

---

### Task 4: Server selector, per-server sessions, auto-connect, Switch Server

**Files:**
- Create: `desktop/src/native/servers.ts`, `desktop/src/selectorPreload.ts`, `desktop/src/selector/index.html`, `teststack/desktop-e2e/specs/selector.spec.ts`
- Modify: `desktop/src/native/window.ts`, `src/main.ts`, `src/native/tray.ts`, `src/world/window.ts`, `forge.config.ts` (preload build entry `src/selectorPreload.ts`, config `vite.preload.config.ts`, target `preload`), `vite.main.config.ts` (a second `closeBundle` plugin that copies `src/selector/index.html` to `.vite/build/selector/index.html`), `teststack/desktop-e2e/lib/app.ts`, `.github/workflows/desktop-build.yml` (smoke expectation)

**Interfaces:**
- Consumes: Task 2 (`ServerStore`, `ServerManager`, `partitionFor`, `SERVER_STORE_NAME`, `SERVER_STORE_DEFAULTS`, `resolveStartTarget`, `originOf`, `isSelectorSender`, `isTrustedSender`), Task 3 harness.
- Produces in `src/native/window.ts` (replacing the export `BUILD_URL`):
  - `export let currentView: WindowView` (initially `{ kind: "selector" }`)
  - `export function activeOrigin(): string | null` — `originOf(currentView.url)` for a chat view, else null
  - `export function selectorFileUrl(): string`
  - `export function createMainWindow(view: WindowView = currentView): void` — upstream's function, parametrised: selector → preload `selectorPreload.js`, default session, `spellcheck: false`, `loadFile(<build>/selector/index.html, { query: view.error ? { error: view.error } : {} })`; chat → preload `preload.js`, `partition: view.partition` when set, `loadURL(view.url)` followed by upstream's reload. Sets `currentView`. Everything else upstream does in it (window-state restore, start hidden, close-to-tray, zoom, reload keys, context menu, config sync) applies to both views.
  - `export function showView(view: WindowView): void` — remembers the old window, calls `createMainWindow(view)`, then on the old window `removeAllListeners()` and `destroy()`, in that order and in the same tick, so `window-all-closed` never fires in between and no stale listener writes the new window's state.
- Produces in `src/native/servers.ts`:
  - `export const FORCED_URL: string | null` (the `--force-server` switch value)
  - `export function initServers(): void` — builds `ServerStore` over `new Store({ name: SERVER_STORE_NAME, defaults: SERVER_STORE_DEFAULTS })`, `ServerManager` with `net.fetch`, `session.fromPartition(partitionFor(id)).clearStorageData()`, `crypto.randomUUID`, `() => new Date()`; registers `server:list`, `server:add`, `server:remove`, `server:connect`, `server:getLastServerId`, `server:getAutoConnectServerId`, `server:setAutoConnect` (argument type checks as 1.1.13: `INVALID_INPUT`), each rejecting with `Error("FORBIDDEN")` unless `isSelectorSender(event.senderFrame?.url, selectorFileUrl())`; registers `ipcMain.on("switchServer")` honoured only for `isTrustedSender(...)`.
  - `export async function openStartWindow(): Promise<void>` — `resolveStartTarget({ forced: FORCED_URL, current, autoConnect })`; forced → `showView({ kind: "chat", url })`; server with `probe` and `!(await manager.isReachable(server))` → `showView({ kind: "selector", error: "Could not connect to <label>. The server may be unreachable." })`; server otherwise → connect; selector → `showView({ kind: "selector" })`. When it connects through auto-connect and `!store.getSwitchHintShown()`: show one silent `Notification` (title `Stoat`, body `Press Ctrl+Shift+S to switch servers. Also in the tray menu.`, `Cmd+Shift+S` on macOS) and `setSwitchHintShown()`.
  - `export function connectTo(server: ServerEntry): void` — `manager.markConnected`, remember it as current, `showView({ kind: "chat", url: server.appUrl, partition: partitionFor(server.id) })`. A second call while a `server:connect` is being handled is ignored.
  - `export function switchToSelector(): void` — no-op when the view is already the selector; clears current, `setBadgeCount(0)`, `showView({ kind: "selector" })`.
  - `export function canSwitchServer(): boolean` — the view is a chat view.
- Produces in the chat preload (`src/world/window.ts`): `switchServer: () => ipcRenderer.send("switchServer")`.
- Produces `window.serverSelector` (selector preload): the seven `server:*` invokers under 1.1.13's method names, `minimise`, `maximise`, `close`, and `platform: process.platform`.

Wiring, upstream files:
- `main.ts`: `app.on("ready", async …)`: `initServers()` and `await openStartWindow()` replace `createMainWindow()`, before `initTray()` (the tray reads `mainWindow`). `activate` with no window → `openStartWindow()` (fixes "macOS `activate` ignores auto-connect"). `second-instance`: guard `mainWindow` being undefined during the start probe. `will-navigate`: `if (!allowNavigation(navigationUrl, activeOrigin())) event.preventDefault()` (fixes "allows any `file://`"; the selector never navigates).
- `window.ts` key handler: `(input.control || input.meta) && input.shift && input.key.toLowerCase() === "s"` → `switchToSelector()`.
- `tray.ts`: a `Switch Server` item above the separator, `enabled: canSwitchServer()`, click → `switchToSelector()`.
- Selector page: the 1.1.13 file `git -C /Users/pedro/dablo show pre-refresh:desktop/src/selector/index.html`, carried over with these changes only: the auto-connect error comes from `new URLSearchParams(location.search).get("error")` and is rendered with `textContent` (remove `window.showAutoConnectError`; the main process no longer calls `executeJavaScript` anywhere); `mapError` gains `INVALID_URL` → `Enter a web address such as chat.example.com.`; on `platform === "darwin"` the three title-bar buttons are hidden (macOS draws its own). Every server-supplied string (label, URL, version) must reach the DOM through `textContent` or `setAttribute`, never `innerHTML`; fix any place where it does not.

- [ ] **Step 1: Write `specs/selector.spec.ts` (failing).** Add to `lib/app.ts`: `selectorWindow(app)` = `windowAt(app, /selector\/index\.html/)`; `addServer(sel: Page, url: string)` (fills `#server-url-input`, clicks `#add-btn`, waits for a card containing the host); `connect(app, sel, stub)` (clicks that card's Connect button, returns `windowAt(app, new RegExp("^" + stub.origin))`). Tests:
  1. `first launch shows the selector`: a selector window; `typeof window.serverSelector.listServers === "function"`; `window.native === undefined`; `#empty-state` visible.
  2. `add and connect`: after `connect`, exactly one window; its title matches `stub chat`; `window.native.switchServer` is a function; `window.serverSelector === undefined`; the stub saw `GET /api/`.
  3. `bad addresses show an error and add nothing`: `file:///etc/passwd` → `#add-error` contains `Enter a web address`; a closed port → contains `Could not reach`; adding the same stub twice → contains `already in your list`; `#server-list` still has one card.
  4. `sessions are separate per server and survive a restart`: on A `localStorage.setItem("k", "A")`; `window.native.switchServer()` → selector; add and connect B → `localStorage.getItem("k") === null`; switch, reconnect A → `"A"`; relaunch with the same `userDataDir`, connect A → still `"A"`.
  5. `double click on Connect opens one window`: `dblclick` → after 2 s `app.windows().length === 1`.
  6. `switching keeps the app alive`: three switch/connect round trips; the process is still running and exactly one window is open each time.
  7. `auto-connect`: enable the card's auto-connect toggle, relaunch with the same `userDataDir` → first window is the stub page, no selector; `stub.close()`, relaunch → selector whose page shows `Could not connect to 127.0.0.1`.
  8. `keyboard shortcut switches`: `Control+Shift+S` on the chat page (`Meta+Shift+S` on macOS) → selector.
  9. `navigation is locked`: chat page `location.href = "https://example.invalid/"` → after 1 s still on `stub.origin`; selector page `location.href = "file:///"` → still the selector.
  10. `the chat page cannot reach selector IPC`: from the main process (`app.evaluate`), `ipcMain` has handlers for `server:list`; on the chat page `window.serverSelector` is undefined (the handler-side sender check is covered by `policy.test.ts`).

- [ ] **Step 2: Push; `WATCH-CI`.** Expected: `selector.spec.ts` red (no selector window), baseline green.

- [ ] **Step 3: Implement** as specified above. Change the CI smoke step to launch with no `--force-server` and expect `selector/index\.html`.

- [ ] **Step 4: Push; `WATCH-CI`.** Expected: all specs green on four e2e targets; smoke shows the selector on the three shipped builds; `lint` and `unit` green.

- [ ] **Step 5: Commit** `feat(desktop): server selector, per-server sessions, auto-connect and Switch Server on upstream's window code` (keeper list: every desktop path above).

---

### Task 5: Permission handlers and spellcheck setting

**Files:**
- Modify: `desktop/src/native/window.ts`
- Create: `teststack/desktop-e2e/specs/permissions.spec.ts`

**Interfaces:**
- Consumes: `decidePermission`, `originOf`, `activeOrigin()`.
- Produces: in `createMainWindow`, for the window's own session (`mainWindow.webContents.session`), on every creation:
  - `setPermissionRequestHandler((wc, permission, cb, details) => cb(decidePermission({ permission, topOrigin: originOf(wc.getURL()), requestingOrigin: originOf(details.requestingUrl), activeOrigin: activeOrigin() })))`
  - `setPermissionCheckHandler((wc, permission, requestingOrigin) => decidePermission({ permission, topOrigin: originOf(wc?.getURL() ?? requestingOrigin), requestingOrigin: originOf(requestingOrigin), activeOrigin: activeOrigin() }))`
  - D2: `spellcheck: config.spellchecker` in `webPreferences` (false for the selector) and `session.setSpellCheckerEnabled(config.spellchecker)`.

- [ ] **Step 1: Write `permissions.spec.ts` (failing).** Launch args add `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`.
  1. `own page`: connected to stub A: `Notification.permission === "granted"`; `getUserMedia({ audio: true })` resolves; `navigator.clipboard.writeText("x")` resolves; `(await navigator.permissions.query({ name: "geolocation" })).state === "denied"`.
  2. `embedded frame from another origin`: stub B started; chat page of A opened at `/?embed=<B origin>`; `window.__frame` reports `Notification.permission === "denied"` and `getUserMedia` rejected with `NotAllowedError`.
  3. `selector page`: `Notification.permission === "denied"`.
- [ ] **Step 2: Push; `WATCH-CI`.** Expected: tests 2 and 3 red (upstream grants everything), test 1's geolocation line red.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Push; `WATCH-CI`.** Expected: green on four targets. If a CI runner has no audio device even with the fake-device switches, keep the `getUserMedia` assertion on Linux and drop it elsewhere, and say so in the report.
- [ ] **Step 5: Commit** `feat(desktop): origin-checked permission handlers, honour the spellcheck setting`.

---

### Task 6: Screen picker thumbnails and sender check

Contract with web: upstream's channels stay (`screenPicker` event → `window.native.onceScreenPicker(cb)`; `window.native.screenPickerCallback(idx, audio)`). Each source keeps `idx`, `name`, `isFullScreen`, `image?` and gains `thumbnail?` (PNG data URL, at most 320×180). A web client that ignores `thumbnail` keeps working.

**Files:**
- Modify: `desktop/src/native/window.ts` (the display-media handler), `desktop/src/world/window.ts` (the source type in `onceScreenPicker` gains `thumbnail?: string`)
- Create: `teststack/desktop-e2e/specs/picker.spec.ts`

**Interfaces:**
- Consumes: `toPickerSources`, `resolvePick`, `THUMBNAIL_SIZE`, `isTrustedSender`, `originOf`, `activeOrigin()`.
- Produces: the handler, installed on the window's session (not `session.defaultSession`), keeping upstream's virtual-mic wrapper, `{ useSystemPicker: true }` and single-source shortcut:
  - deny (`originalCallback(null)` as upstream's catch does) when `originOf(request.securityOrigin) !== activeOrigin()`;
  - `desktopCapturer.getSources({ types: ["screen", "window"], fetchWindowIcons: true, thumbnailSize: THUMBNAIL_SIZE })`; no sources → deny;
  - one pending pick at a time, held in a module variable: a new request first answers the previous one with `callback({})` and removes its listener;
  - the answer listener is `ipcMain.on("screenPickerCallback", …)`, ignores events for which `isTrustedSender(event.senderFrame?.url, event.senderFrame === event.sender.mainFrame, activeOrigin())` is false (it keeps waiting), and on a trusted event removes itself and answers with `resolvePick(idx, audio, sources.length)`: `null` → `callback({})`, else `{ video: sources[idx], audio: "loopback" }` when audio, `{ video: sources[idx] }` otherwise;
  - the pending pick is also cancelled when the window is destroyed (`showView`).

- [ ] **Step 1: Write `picker.spec.ts` (failing).** Skipped on macOS (`test.skip(process.platform === "darwin", "no screen-recording grant on CI; macOS 15 uses the system picker")`). Connected to the stub:
  1. `sources carry thumbnails`: register `native.onceScreenPicker(s => (window.__sources = s))`, click `#share`; `__sources` has at least one entry; every entry has integer `idx`, string `name`, boolean `isFullScreen`; at least one has `thumbnail` starting `data:image/png;base64,` with length > 1000.
  2. `picking a source starts the share`: then `native.screenPickerCallback(0, false)` → `window.__share === "ok:1"`.
  3. `cancel and bad answers reject`: `screenPickerCallback(-1, false)` → `__share` starts with `err:`; again with `999` → `err:`; then a normal pick still gives `ok:1`.
  4. `a second request replaces the first`: click `#share` twice (re-registering `onceScreenPicker`), answer once → exactly one `ok:1`, and no unhandled error in the main process (`app.evaluate` reading a counter that a `process.on("uncaughtException")` hook, installed by the test, increments).
- [ ] **Step 2: Push; `WATCH-CI`.** Expected: test 1 red on the `thumbnail` assertion, test 3's `999` case red or hanging.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Push; `WATCH-CI`.** Expected: green on Linux x64, Linux arm64 and Windows. If the Windows runner returns no capturable source, mark the spec Linux-only with the observed reason and add the Windows picker to the hand checklist (Task 8).
- [ ] **Step 5: Commit** `feat(desktop): window thumbnails in the screen picker, validate the picker answer and its sender`.

---

### Task 7: flashFrame, update source, Discord RPC login

**Files:**
- Modify: `desktop/src/native/window.ts`, `src/world/window.ts`, `src/main.ts`, `src/native/discordRpc.ts`, `forge.config.ts` (publisher repository)
- Create: `teststack/desktop-e2e/specs/bridge.spec.ts`, `tests/ci/desktop-update-source.bats`

**Interfaces:**
- Consumes: `flashAction`, `isTrustedSender`, `activeOrigin()`; plan 4's contract: "preload exposes `flashFrame(flash?: boolean)`; `true`/omitted starts flashing, `false` stops. The main process should also stop on window focus."
- Produces (preload): `flashFrame: (flash?: boolean) => ipcRenderer.send("flashFrame", flash !== false)`.
- Produces (main, app-wide next to upstream's `minimise`/`maximise`/`close` handlers): `ipcMain.on("flashFrame", (event, flash) => …)`: ignored unless trusted sender and `mainWindow` alive; `flashAction(flash, mainWindow.isFocused())` → `"start"`: `mainWindow.flashFrame(true)`, `"stop"`: `mainWindow.flashFrame(false)`, `"none"`: nothing. In `createMainWindow`: `mainWindow.on("focus", () => mainWindow.flashFrame(false))`.
- Badge count: upstream's `setBadgeCount` channel and preload method are already what plan 4 calls; the fix in the verdict row (pending requests plus unreads) is plan 4's `computeBadgeCount`. Desktop adds only the reset in `switchToSelector` (Task 4).
- Update source: in `main.ts`, `updateElectronApp({ updateSource: { type: UpdateSourceType.ElectronPublicUpdateService, repo: "Kildall/dablo" }, onNotifyUser })` inside `try { … } catch (error) { console.error("auto-update unavailable:", error) }` (D3). Upstream's Linux branch (no updater) and its update notification stay. `forge.config.ts` publisher → `{ owner: "Kildall", name: "dablo" }`.
- D1: `await rpc.login({ clientId: … })` inside the existing `try`.

- [ ] **Step 1: Write the failing tests.**

```bash
# tests/ci/desktop-update-source.bats
@test "the app updates from Kildall/dablo" { grep -q 'repo: "Kildall/dablo"' desktop/src/main.ts; }
@test "the forge publisher is dablo's repo, not upstream's" {
  grep -q 'owner: "Kildall"' desktop/forge.config.ts; grep -q 'name: "dablo"' desktop/forge.config.ts
  ! grep -q 'for-desktop' desktop/forge.config.ts
}
@test "package.json version and repository are upstream's (never bumped in the tree)" {
  . scripts/refresh/pins.env
  [ "$(jq -r .version desktop/package.json)" = "$(git show "$DESKTOP_REF:package.json" | jq -r .version)" ]
  [ "$(jq -r .repository desktop/package.json)" = "stoatchat/desktop" ]
}
```
  (The third test needs the upstream ref; guard it with `git rev-parse -q --verify "$DESKTOP_REF" >/dev/null || skip "upstream refs not fetched"` so it skips in CI.)

  `bridge.spec.ts`, connected to the stub, with `BrowserWindow.prototype.flashFrame` replaced through `app.evaluate` by a recorder at `globalThis.__flash`:
  1. `flashFrame(false) always stops`: `native.flashFrame(false)` → `__flash` ends with `false`.
  2. `flashFrame() never throws and only flashes an unfocused window`: `native.flashFrame()`; if the main process reports the window focused, `__flash` has no `true`; otherwise it ends with `true`. Then emit `focus` on the window from the main process → `__flash` ends with `false`.
  3. `badge`: `native.setBadgeCount(3)` then `0` raise no main-process error; on macOS `app.getBadgeCount()` reads `3` then `0`; on Windows `fs.existsSync(path.join(app.getAppPath(), ".vite/build/badges/3.ico"))` is true in the main process.
  4. `native API surface`: keys include `flashFrame`, `switchServer`, `setBadgeCount`, `onceScreenPicker`, `screenPickerCallback`, `versions`.
- [ ] **Step 2: Run** `bats tests/ci/desktop-update-source.bats` (first two fail) and push; `WATCH-CI` (bridge spec red on `flashFrame`).
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `bats -r tests` green locally; push; `WATCH-CI` green.
- [ ] **Step 5: Commit** `feat(desktop): flashFrame bridge that stops on focus`, `feat(desktop): update from Kildall/dablo, survive a missing updater`, `fix(desktop): await the Discord RPC login so failures retry`.

---

### Task 8: Live checks on the Pi and on the Mac mini; hand-off notes

**Files:**
- Create: `teststack/desktop-e2e/playwright.live.config.ts` (testDir `live`, timeout 240 s, refuses any `E2E_BASE_URL` whose host is not `dablo-test.kildall.ar`, as `teststack/e2e/playwright.config.ts` does), `teststack/desktop-e2e/live/teststack.spec.ts`, `scripts/desktop/pi-e2e.sh`
- Modify: `docs/superpowers/plans/2026-12-05-upstream-refresh-roadmap.md`

**Interfaces:**
- Consumes: artifact `e2e-linux-arm64` and `desktop-macos` of the newest green `Desktop: branch build` run on `refresh/p5`; `teststack/e2e/lib/{session,rtc}.ts` (`registerUser`, `login`, `prepareContext`, `uniqueSuffix`, the call and screen-share helpers used by `teststack/e2e/specs/call.spec.ts`, `expectMediaFlowing`); the compose service `e2e` (Playwright 1.65.2 image, LAN address `10.0.10.93`, resolves `dablo-test.kildall.ar`).
- Produces: `scripts/desktop/pi-e2e.sh <dir with the unpacked e2e-linux-arm64 build> [playwright args]`: rsyncs `teststack/desktop-e2e/` to `dietpi@10.0.10.4:/opt/compose/dablo-test/desktop-e2e/`, `teststack/e2e/lib/` into its `.e2e-lib/`, and the build into its `app/`; runs `docker compose --profile e2e run --rm -T -w /dwork -v /opt/compose/dablo-test/desktop-e2e:/dwork -e DESKTOP_APP=/dwork/app/stoat-desktop -e DESKTOP_EXTRA_ARGS="--no-sandbox --use-fake-device-for-media-stream --use-fake-ui-for-media-stream" e2e xvfb-run -a npx playwright test -c playwright.live.config.ts <args>`; copies `test-results/` and `playwright-report/` back; exits with Playwright's status. It does not take the lock and does not deploy: the caller does both. It changes no shared file.

- [ ] **Step 1: Write `live/teststack.spec.ts`.** Imports helpers from `../.e2e-lib/session` and `../.e2e-lib/rtc`. One Electron app per test, fresh `userDataDir`.
  1. `add the test stack by address and reach its login page`: selector → add `dablo-test.kildall.ar` (no scheme) → card label `dablo-test.kildall.ar` → Connect → a window on `https://dablo-test.kildall.ar` showing the web client's login form.
  2. `register, restart, still logged in`: `registerUser` on that window (the stack runs with `invite_only = false`); app shell visible; `window.native.versions.desktop()` matches `/^\d+\.\d+\.\d+$/`; `Notification.permission === "granted"`; close the app, relaunch with the same `userDataDir`, connect → app shell without logging in.
  3. `screen share through the desktop picker reaches a browser viewer`: desktop user creates a server and voice channel (the same setup `call.spec.ts` uses), a headless Chromium viewer from the same Playwright joins; desktop user joins the call and clicks the screen-share button; the web client's dialog `Pick a Screen to Share` lists at least one source; `Go`; the viewer's `expectMediaFlowing(viewer, "video")` passes.
- [ ] **Step 2: Fetch the build.** `gh run download <run id> -n e2e-linux-arm64 -D <scratch dir>` and unpack.
- [ ] **Step 3: Run on the Pi.** Read `~/docker/pi/CLAUDE.md`. Take the lock; `teststack/deploy.sh --tag refresh` (clean upstream server and web: nothing in these three scenarios needs plans 2 to 4); `scripts/desktop/pi-e2e.sh <dir>`; release the lock (also on failure). Expected: 3 passed. Fix what fails in the desktop code or the harness (back through CI) and re-run. If Electron cannot start in the container on the Pi's 16K-page kernel, record the error, run scenarios 1 and 2 by hand-driving the macOS build in Step 4 with `--force-server`, and park scenario 3 with that evidence.
- [ ] **Step 4: macOS on the Mac mini.** `gh run download <run id> -n desktop-macos -D <scratch dir>`; unzip into its own directory; `xattr -dr com.apple.quarantine <dir>/Stoat.app`; then
  `scripts/desktop/smoke.sh <dir>/Stoat.app/Contents/MacOS/stoat-desktop 'selector/index\.html'` → `SMOKE PASS`, and
  `scripts/desktop/smoke.sh <dir>/Stoat.app/Contents/MacOS/stoat-desktop '^https://dablo-test\.kildall\.ar/' --force-server=https://dablo-test.kildall.ar` → `SMOKE PASS`.
  Also record `codesign -dv <dir>/Stoat.app 2>&1 | head -3` (expected: ad-hoc signature) and `defaults read <dir>/Stoat.app/Contents/Info.plist CFBundleShortVersionString` (expected: the `version.sh` output). No process named `stoat-desktop` may be left running afterwards.
- [ ] **Step 5: Roadmap.** In "Carried forward", replace the Plan 5 bullet by "done" with the run id and commit, and add under Plan 6:
  - **Desktop release procedure:** bump `DABLO_DESKTOP_BUILD` in `scripts/desktop/release.env` for every release after the first; merging to `main` builds a draft release tagged `v<version.sh output>`; before publishing, test the update on Windows without publishing: on a machine with dablo 1.1.13 installed and logged in, download the draft's `RELEASES` and `Stoat-<version>-full.nupkg` into one folder and run `"%LocalAppData%\Stoat\Update.exe" --update=<that folder>`, then restart the app. Publish the draft as a normal (not pre-release) release only after the checklist passes: `update.electronjs.org` serves only published, non-prerelease releases.
  - **Windows checklist (a person, once):** after the update the tray shows the new version; the server list is intact and the user is still logged in; auto-connect starts straight into the server; `Ctrl+Shift+S` and tray → Switch Server show the selector; screen share: the picker lists screens and windows, sharing a window with audio works; a friend request while the window is in the background flashes the taskbar button and the flash stops on focus; the taskbar overlay badge shows the count and clears; desktop notifications appear; close-to-tray and start-minimised behave as in Settings → Desktop; a fresh install from `stoat-desktop-setup.exe` on a profile without dablo works (SmartScreen warning expected: the build is unsigned).
  - **macOS:** unsigned, so no auto-update: users download the zip, clear quarantine or right-click → Open, and replace the app by hand.
  - **After the orchestrator merges plans 3 and 4:** re-run `scripts/desktop/pi-e2e.sh` against the merged web image, and add a live check that a friend request raises `setBadgeCount` and `flashFrame` from the real web client.
  - **Web picker dialog (not done by plan 5, see Task 9).**
- [ ] **Step 6: Commit** `test(desktop): live checks against the test stack, Pi runner script` and `docs: desktop release procedure and Windows checklist for plan 6`; push; `bats -r tests` green.

---

### Task 9 (not executed by this plan's controller): show the thumbnails in the web picker dialog

The verdict row says "upstream's picker modal shows them", and plan 3 leaves the picker's frame-rate control to plan 5. Both are edits to an existing file under `web/` (`packages/client/components/modal/modals/ScreenSharePicker.tsx`, plus the source type in `components/modal/types.ts` and `settings/user/Native.tsx`), which this plan's controller was told not to make while plans 3 and 4 are rewriting `web/`. Until it is done the dialog shows a 36-px icon per source (the thumbnail for screens, which have no icon), and the frame rate is the saved setting.

For whoever picks it up after the merge: sources carry `thumbnail?: string`; render it as a 16:9 tile (about 160×90) above the name in a grid instead of the 60-px rows, fall back to the `Avatar` when it is missing; add the same `15 FPS / 30 FPS / 60 FPS` `Form2.ButtonGroup` plan 3 put in `ScreenShareSettings.tsx`, stored to `voice.screenShareFrameRate` on submit; list the paths in `scripts/refresh/web-keepers.txt`; extend scenario 3 of `live/teststack.spec.ts` to assert an `<img>` with a `data:image/png` source inside the dialog.

---

## Out of scope

- The release itself, the draft on `main`, publishing, the Windows update test: plan 6, with the owner.
- Code signing on macOS and Windows.
- Flatpak, deb and AppX packages. D4's two portal talk-names are not carried (upstream's Flatpak block is kept untouched and not built).
- D5 (`start.sh`): dropped by owner decision. D6 (assets): already in the tree from plan 1; Task 1 adds the two files upstream's code needs beyond them.
- Rebranding the app (name, icons, Discord RPC text): unchanged from 1.1.13 and upstream.

## Decisions for the owner to confirm

1. **Version scheme:** dablo desktop version = `MAJOR.MINOR.(PATCH×100 + build)` of the upstream version, so upstream 1.6.0 build 1 ships as **1.6.1** (tag `v1.6.1`). Plain numeric because Squirrel on Windows compares pre-release suffixes as text (`dablo10` sorts below `dablo2`) and the update service ignores pre-releases. Cost: dablo 1.6.1 is not upstream 1.6.1; the mapping is in `scripts/desktop/version.sh`. A later move to another scheme is possible only upwards.
2. **No web edits from this plan:** the picker sends thumbnails, but the web dialog still shows small icons until Task 9 is done by whoever owns `web/` after the merge.
3. **Permissions granted to the connected server's own pages:** microphone/camera, screen capture, protected media, notifications, clipboard read and write, speaker selection, fullscreen. Embedded third-party frames get fullscreen only. 1.1.13 did not grant notifications or clipboard in its check handler; upstream grants everything.
4. **Auto-connect hint:** shown once per install as a silent system notification instead of a toast drawn inside the server's page on every start. Switch Server is always in the tray menu.
5. **Auto-connect when the server is down:** the app waits up to 5 seconds, then shows the selector with an error (1.1.13 behaviour). On macOS, re-opening from the dock returns to the server that was open, or auto-connects.
6. **Linux:** zip only, no auto-update, as with 1.1.13. An arm64 Linux build exists only as a test artifact for the Pi.
7. **macOS icon:** `icon.icns` generated from dablo's existing 512-px icon; upstream's newer `.icon` bundle is in their private assets repo.
8. **Selector IPC and the dablo-added channels check their sender** (selector page, or the main frame of the connected server); upstream's own channels (`minimise`, `maximise`, `close`, `setBadgeCount`) are left as upstream wrote them.
9. **Two workflows:** `Desktop` (main only, draft release) and `Desktop: branch build` (read-only token, artifacts only). Branch builds run on pushes that touch `desktop/`, its tests or scripts.
10. **Discord Rich Presence** still advertises "stoat.chat" with Stoat's client id, as in 1.1.13 and upstream; say so if a private instance should not do that.
