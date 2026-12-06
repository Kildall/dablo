# Refresh 4: Social, admin UI, settings, removals (web) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-add dablo's social features, Instance Admin page, sign-up auto-login, settings changes, removals and web branding on top of pristine upstream for-web v0.18.3, each as a small named commit inside `web/`, proven by CI unit tests and scripted scenarios on the Pi test stack.

**Architecture:** Everything dablo adds lives in new files next to the upstream code it extends (`src/lib/dablo/`, `components/client/FriendNotificationsWorker.tsx`, `components/modal/modals/addFriend/`, `components/app/interface/settings/admin/`, …); upstream files get only the few lines that wire those in, and every touched path is recorded in a keeper list that the tree test enforces. Logic that can be wrong (lookup debounce and race guard, relationship transitions, badge count, invite status and payload, auto-login decision) sits in plain `.ts` modules with vitest tests, following upstream's `doubleClickJoin.ts` pattern; components stay thin. dablo-only endpoints are called through one documented thin wrapper because the generated `stoat-api` client cannot carry them.

**Tech Stack:** SolidJS 1.9, TypeScript, Lingui 6 (`@lingui/solid/macro`), mdui, `stoat-api` 0.16.0, vitest, Playwright (test stack), bats, bash, Docker on the Pi.

**Spec:** `docs/superpowers/specs/2026-12-05-upstream-refresh-design.md` (verdict tables "Friends and social", "Registration invites, admin, login" web parts, "Settings, removals, build" web parts; "Additions after plan 1 started"). Owner decisions and the W-items: `docs/superpowers/specs/2026-12-05-unlisted-changes.md`. Roadmap: `docs/superpowers/plans/2026-12-05-upstream-refresh-roadmap.md` (plan 4 row and its "Carried forward" item). Plan 2 (server endpoints, admin CLI, `invite_only` switch): `docs/superpowers/plans/2026-12-06-refresh-2-server-keepers.md`.

## Global Constraints

- Nothing from this work is pushed as `ghcr.io/kildall/dablo-*:latest`. Never push to `main`. Pushing `upstream-refresh` to `origin` is expected (CI runs on it).
- Never run the `Desktop` workflow (on `main` it creates a draft release); this plan never touches `desktop/`.
- The live stack (Colima VM, `/opt/compose/dablo`, `/opt/stacks/dablo`) is read-only. No command in this plan runs on the VM.
- Read `~/docker/pi/CLAUDE.md` before any command on the Pi (`ssh dietpi@10.0.10.4`). The Pi host cannot reach its own macvlan IPs (`10.0.10.91`–`.93`): check them from the Mac. `scp` is broken on the Pi: use rsync or an ssh pipe. No host-published ports. Any container this plan starts on the Pi is `--rm`, on the default bridge, and named `dablo-webdev-*`.
- No secret goes into git or logs. Test-account credentials are generated per run and passed only as `E2E_*` environment variables.
- Tests on the stack create uniquely named users (`uniqueSuffix()` in `teststack/e2e/lib/session.ts`, emails `@example.invalid`) and never read or change pre-existing users, servers or invites.
- `CLAUDE.md` banner: inside `web/` change nothing except as a named dablo commit of this plan; never bump `web/package.json` `version` or `web/.release-please-manifest.json`.
- Every change inside `web/` is its own Conventional Commit named for the feature (`feat(web): …`, `fix(web): …`, `chore(web): …`), and every web path it creates, edits or deletes is listed in `scripts/refresh/web-keepers.txt` in the same commit.
- Every commit message ends with the trailer `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Prefer new files to edits of upstream files; each task lists the upstream files it edits. Never destructure reactive props; use `splitProps`.
- Upstream conventions for all new UI: `Symbol` icons from `@revolt/ui`, `Trans`/`useLingui` from `@lingui/solid/macro`, SDK types from `@stoat/lib`, modals through the registry in `components/modal/types.ts` + `modals.tsx`, user feedback through `useSnackbar()` or `useModals().showError`.
- i18n: every new user-visible string goes through a Lingui macro. Never edit `web/packages/client/components/i18n/catalogs/**` (generated). CI compiles the existing catalogs; upstream's `web/Dockerfile` runs `lingui extract` then `lingui compile` before `vite build`, so new strings enter every catalog (English source as fallback) in the image. Task 1's tree test fails if a catalog file differs from upstream.
- No Node toolchain on the Mac. Unit tests, lint, format and typecheck are authoritative in CI job `web` of `.github/workflows/checks.yml` (workflow `Upstream test suites`). `scripts/dev/pi-web.sh` (Task 1) gives a faster red/green loop on the Pi; it is a convenience, not the gate.
- CI watch command used below as `WATCH-CI`: `gh run watch "$(gh run list --branch upstream-refresh --workflow 'Upstream test suites' --limit 1 --json databaseId -q '.[0].databaseId')" --exit-status`. Expected: exit 0, job `Web (lint, format, typecheck, unit)` green.

## Review Focus

1. Add Friend: a lookup fires on a partial tag, or a slow earlier response overwrites a later one and the preview shows the wrong person → `createLookupScheduler` tests for partial tags and out-of-order resolution. (Task 6)
2. A relationship event for a user not yet in the cache (first friend request from a stranger) reports the wrong previous state, or a repeated identical event produces a second toast → handler tests for "unknown user" and "same state emits nothing". (Task 3)
3. A browser without `window.native`, or a desktop build without `flashFrame`, crashes the worker → `nativeBridge` tests with `window.native` absent and with `flashFrame` missing. (Task 5)
4. The desktop badge counts outgoing requests, muted channels or a read conversation, or goes stale after accept → `computeBadgeCount` tests, and the e2e asserts the badge drops back after accepting. (Tasks 5, 15)
5. Creating an invite with an expiry typed in local time is stored shifted, or a past expiry / `0` max uses reaches the server and comes back as an opaque error → `buildInvitePayload` tests (local `datetime-local` → UTC ISO, past expiry rejected, `0` and `1.5` rejected). (Task 10)

---

## File structure

Created (all inside `web/packages/client/` unless the path says otherwise):

| Path | Responsibility |
|---|---|
| `scripts/refresh/web-keepers.txt` (repo root) | Every web path dablo changes; the tree test's allow-list |
| `scripts/dev/pi-web.sh`, `tests/dev/pi-web.bats` (repo root) | Run pnpm/vitest/tsc/eslint/prettier for `web/` in a throwaway Node container on the Pi |
| `src/lib/dablo/types.ts` | `RegistrationInvite`, `InviteClaim`, `DataCreateRegistrationInvite` |
| `src/lib/dablo/request.ts`, `request.test.ts` | `requestUntyped`: thin wrapper for routes missing from `stoat-api` |
| `src/lib/events/userRelationship.test.ts` | Tests for the `userRelationshipChanged` emission |
| `components/ui/components/design/snackbarActions.ts`, `.test.ts` | Resolves one or two snackbar actions |
| `components/client/friendNotifications.ts`, `.test.ts` | `classifyRelationshipChange`, `computeBadgeCount` |
| `components/client/nativeBridge.ts`, `.test.ts` | Guarded `setBadgeCount` / `flashFrame` calls into the desktop preload |
| `components/client/FriendNotificationsWorker.tsx` | Toasts, OS notification, badge, flash |
| `components/modal/modals/addFriend/lookupScheduler.ts`, `.test.ts` | Debounced, race-guarded lookup |
| `components/modal/modals/addFriend/LookupPreview.tsx` | Preview row under the Add Friend form |
| `src/interface/friends/FriendsEmptyState.tsx`, `FriendQuickActions.tsx` | Empty state and Message quick action |
| `components/app/menus/inviteToServer.ts`, `.test.ts`, `InviteToServerSubMenu.tsx` | Invite to Server submenu |
| `components/app/interface/settings/admin/inviteStatus.ts`, `.test.ts`, `RegistrationInvites.tsx` | Instance Admin page |
| `components/modal/modals/registrationInvitePayload.ts`, `.test.ts`, `CreateRegistrationInvite.tsx` | Create-invite modal |
| `components/auth/src/flows/signupAutoLogin.ts`, `.test.ts` | W1 decision and cancelled-login detection |
| `components/app/interface/settings/user/appearance/CompactModeOption.tsx` | Compact mode checkbox in Appearance |
| `assets/web/*` (6 files) | Brand assets picked up by `scripts/copyAssets.mjs` |
| `teststack/e2e/lib/social.ts`, `lib/fakeNative.ts`, `make-admin.sh` (repo root) | E2E helpers and the privileged-user fixture |
| `teststack/e2e/specs/{friend-requests,add-friend,home,invite-to-server,settings,removals,admin-invites,signup}.spec.ts` | Scripted scenarios |

Modified upstream files are listed per task. Files this plan shares with plan 3 (voice/call UI): `components/app/menus/UserContextMenu.tsx` (Tasks 9, 12; plan 3 edits its screen-share block, lines ~396–449), `scripts/refresh/web-keepers.txt` + `tests/refresh/tree.bats` (Task 1; every plan-3 commit must append too), `teststack/e2e/lib/session.ts` (Task 15; plan 3 tightens `twoInCall`), and possibly `components/ui/components/design/Snackbar.tsx` (Task 4, if plan 3's camera error toasts change it), `src/Interface.tsx` (Task 5), `components/modal/types.ts` + `modals.tsx` (Task 10, if plan 3 registers a modal), `web/packages/client/package.json` + `web/pnpm-lock.yaml` (Task 13). Sequence: land Task 1 before plan 3's first web commit; rebase whichever plan lands second on these files.

---

### Task 1: Keeper list, tree test and a Pi-side web toolchain

The plan-1 test "web differs from upstream only by submodule plumbing" fails as soon as any dablo commit lands in `web/`. This turns it into an allow-list. (If plan 3 already did this, append to its list and skip Steps 1–4.)

**Files:**
- Create: `scripts/refresh/web-keepers.txt`, `scripts/dev/pi-web.sh`, `tests/dev/pi-web.bats`
- Modify: `tests/refresh/tree.bats` (the web test), `scripts/refresh/README.md`

**Interfaces:**
- Produces: `scripts/refresh/web-keepers.txt`: one path per line relative to `web/`, exact (no globs), `#` comments allowed, kept sorted. Every later task appends its paths.
- Produces: `scripts/dev/pi-web.sh <install|unit|typecheck|lint|fmt|lock> [args]`. Rsyncs `web/` (excluding `node_modules/`, `dist/`, `packages/client/public/assets`, `packages/client/styled-system`) to `dietpi@10.0.10.4:/home/dietpi/dablo-webdev/web/`, then runs in `docker run --rm --name dablo-webdev-$$ -v …/web:/w -v dablo-webdev-store:/pnpm-store -w /w node:24-alpine` with `corepack prepare pnpm@11.3.0 --activate`:
  - `install`: `pnpm install --frozen-lockfile`;
  - `unit [vitest args]`: install, then `pnpm --filter client exec vitest run "$@"`;
  - `typecheck`: install, `pnpm --filter solid-livekit-components build`, `pnpm --filter client exec lingui compile --typescript`, `node scripts/copyAssets.mjs`, `panda codegen` (as `web/Dockerfile`), then `pnpm --filter client exec tsc --noEmit`;
  - `lint`: `pnpm exec eslint --ext .ts,.tsx packages/client` and `pnpm exec prettier --check 'packages/client/**/*.{ts,tsx,json}'` (CI's `mise lint` / `mise format`);
  - `fmt <paths…>`: `prettier --write` on the given paths (relative to `web/`) and rsync exactly those paths back;
  - `lock`: `pnpm install --lockfile-only --ignore-scripts` and rsync back `pnpm-lock.yaml` only.

- [ ] **Step 1: Write the failing tests.** In `tests/refresh/tree.bats` replace the web test with:

```bash
@test "web differs from upstream only by plumbing and listed keepers" {
  run bash -c "git diff --name-only $WEB_REF HEAD:web \
    | grep -v -E '^(\.gitmodules|packages/client/assets(/|\$)|packages/solid-livekit-components(/|\$))' \
    | grep -v -x -F -f <(grep -v -E '^(#|\$)' scripts/refresh/web-keepers.txt)"
  [ -z "$output" ]
}
@test "every listed keeper really differs from upstream" {
  run bash -c "comm -13 <(git diff --name-only $WEB_REF HEAD:web | sort) <(grep -v -E '^(#|\$)' scripts/refresh/web-keepers.txt | sort)"
  [ -z "$output" ]
}
@test "generated i18n catalogs are never edited" {
  run git diff --name-only "$WEB_REF" HEAD:web -- packages/client/components/i18n/catalogs
  [ -z "$output" ]
}
```

`tests/dev/pi-web.bats` (`ssh`, `rsync` stubbed on `PATH`, recording their arguments to `$BATS_TMPDIR/calls`):

```bash
@test "unknown subcommand fails" { run scripts/dev/pi-web.sh frobnicate; [ "$status" -ne 0 ]; }
@test "fmt without paths fails"  { run scripts/dev/pi-web.sh fmt; [ "$status" -ne 0 ]; }
@test "runs a pinned node image, never latest" {
  run scripts/dev/pi-web.sh unit
  grep -q 'node:24-alpine' "$BATS_TMPDIR/calls"
  ! grep -q ':latest' "$BATS_TMPDIR/calls"
}
@test "never touches the test stack directory" {
  run scripts/dev/pi-web.sh lint
  ! grep -q '/opt/compose' "$BATS_TMPDIR/calls"
}
```

- [ ] **Step 2: Run** `bats tests/refresh/tree.bats tests/dev/pi-web.bats`. Expected: the keeper tests fail (no list file), pi-web tests fail (no script). The catalogs test passes.
- [ ] **Step 3: Implement** `pi-web.sh` (`set -euo pipefail`, shellcheck clean) and create `web-keepers.txt` with a header comment only.
- [ ] **Step 4: Run** the same command. Expected: all pass.
- [ ] **Step 5: Smoke the toolchain:** `scripts/dev/pi-web.sh unit`. Expected: upstream's vitest suite passes (the live client test is skipped without `TOKEN`).
- [ ] **Step 6: Document** in `scripts/refresh/README.md`: the keeper list, that `packages/client/assets/` (Task 14) must be kept, not deleted, when a future subtree merge reports the assets gitlink conflict.
- [ ] **Step 7: Commit** `test(refresh): allow-list dablo's web keepers and add a Pi web toolchain`.

---

### Task 2: SDK — registration-invite methods and `lookupUser`

`stoat-api`'s `APIRoutes` is a closed type alias (no declaration merging), and at runtime `API.req` drops `params` for any route its generated `pathResolve` table does not know, so a POST to `/admin/invites` would send `{}`. The typed client is therefore not usable for these four dablo-only routes. `requestUntyped` reuses the client's own `api.config` (base URL and session header) and mirrors `API.req`'s error contract, so callers and `useError` see the same shapes. No generated file is edited.

**Files:**
- Create: `src/lib/dablo/types.ts`, `src/lib/dablo/request.ts`, `src/lib/dablo/request.test.ts`
- Modify (upstream): `src/lib/Client.ts` (three methods), `src/lib/collections/UserCollection.ts` (one method)

**Interfaces:**
- Produces (`src/lib/dablo/types.ts`, shapes from `pre-refresh:server/crates/delta/src/routes/admin/invite_create.rs`):
  - `interface InviteClaim { user_id: string; claimed_at: string }`
  - `interface RegistrationInvite { code: string; created_by: string; created_at: string; expires_at?: string; max_uses?: number; times_used: number; claims: InviteClaim[]; revoked: boolean }`
  - `interface DataCreateRegistrationInvite { code?: string; max_uses?: number; expires_at?: string }`
- Produces: `requestUntyped<T>(api: API, method: "GET" | "POST" | "DELETE", path: \`/${string}\`, options?: { query?: Record<string, string>; body?: unknown }): Promise<T>` — URL is `api.config.baseURL + path + "?" + URLSearchParams(query)` (no `?` when no query); headers `api.config.headers`, plus `Content-Type: application/json` when `body` is given; 204 → `null`; non-OK → rejects with the parsed JSON body if it parses, else the raw text.
- Produces on `Client`: `createRegistrationInvite(data: DataCreateRegistrationInvite): Promise<RegistrationInvite>` (POST `/admin/invites`), `listRegistrationInvites(): Promise<RegistrationInvite[]>` (GET `/admin/invites`), `revokeRegistrationInvite(code: string): Promise<void>` (DELETE `/admin/invites/${encodeURIComponent(code)}`; plan 2 makes it a soft revoke).
- Produces on `UserCollection`: `lookupUser(username: string, discriminator: string): Promise<User | undefined>` (GET `/users/lookup` with query `username`, `discriminator`; a rejection whose `type` is `"NotFound"` → `undefined`; any other rejection propagates; success → `this.getOrCreate(data._id, data)`).

- [ ] **Step 1: Write the failing tests** in `src/lib/dablo/request.test.ts` (`vi.stubGlobal("fetch", vi.fn(...))`, `api = new API({ baseURL: "https://x.invalid/api", authentication: { revolt: { token: "tok" } } })`):

```ts
test("builds the URL with an encoded query and the session header", async () => {
  await requestUntyped(api, "GET", "/users/lookup", { query: { username: "a b", discriminator: "0001" } });
  expect(fetchMock.mock.calls[0][0]).toBe("https://x.invalid/api/users/lookup?username=a+b&discriminator=0001");
  expect(fetchMock.mock.calls[0][1].headers["X-Session-Token"]).toBe("tok");
});
test("sends a JSON body with content type on POST", async () => {
  await requestUntyped(api, "POST", "/admin/invites", { body: { max_uses: 2 } });
  const init = fetchMock.mock.calls[0][1];
  expect(init.method).toBe("POST");
  expect(init.headers["Content-Type"]).toBe("application/json");
  expect(JSON.parse(init.body)).toEqual({ max_uses: 2 });
});
test("resolves null on 204", async () => { /* 204 response */ await expect(requestUntyped(api, "DELETE", "/admin/invites/x")).resolves.toBeNull(); });
test("rejects with the parsed error body", async () => { /* 404 {"type":"NotFound"} */
  await expect(requestUntyped(api, "GET", "/users/lookup")).rejects.toEqual({ type: "NotFound" });
});
test("rejects with raw text when the body is not JSON", async () => { /* 502 "bad gateway" */
  await expect(requestUntyped(api, "GET", "/x")).rejects.toBe("bad gateway");
});
```

- [ ] **Step 2: Run** `scripts/dev/pi-web.sh unit src/lib/dablo`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `types.ts`, `request.ts`, the three `Client` methods (placed after `logout()`), and `UserCollection.lookupUser` (after `fetch`). Import the types in later tasks from `@stoat/lib/dablo/types` (the tsconfig maps `@stoat/lib/*`), so `src/lib/index.ts` stays untouched.
- [ ] **Step 4: Run** `scripts/dev/pi-web.sh unit src/lib/dablo` and `scripts/dev/pi-web.sh typecheck`. Expected: PASS, no type errors.
- [ ] **Step 5: Append** the five paths to `web-keepers.txt`; `bats tests/refresh/tree.bats` passes.
- [ ] **Step 6: Commit** `feat(web): SDK methods for registration invites and user lookup`, push, `WATCH-CI`.

---

### Task 3: SDK — `userRelationshipChanged` event

**Files:**
- Create: `src/lib/events/userRelationship.test.ts`
- Modify (upstream): `src/lib/Client.ts` (`Events` type: replace the comment `// ^ userRelationshipChanged…` with the real entry), `src/lib/events/v1.ts` (`case "UserRelationship"`, line ~974)

**Interfaces:**
- Produces: `Events["userRelationshipChanged"]: [user: User, previous: RelationshipStatus, next: RelationshipStatus]` (`RelationshipStatus` from `stoat-api`).
- Behaviour: in the handler, read `previous` before `getOrCreate` (`client.users.has(id) ? getUnderlyingObject(id).relationship ?? "None" : "None"`), keep upstream's `getOrCreate` + delegated `UserUpdate` unchanged, then emit only when `previous !== event.user.relationship`. No deletion of the user on `"None"` (the old delete-user-on-None branch is not carried).

- [ ] **Step 1: Write the failing tests** (`const client = new Client()`, `listener = vi.fn()`, `client.on("userRelationshipChanged", listener)`, events fed through `handleEvent(client, event, () => {})` from `./v1.js`; `apiUser(id, relationship)` builds a minimal `stoat-api` `User`):

```ts
test("a request from an unknown user reports None -> Incoming", async () => {
  await handleEvent(client, { type: "UserRelationship", user: apiUser("U1", "Incoming"), status: "Incoming" }, noop);
  expect(listener).toHaveBeenCalledWith(client.users.get("U1"), "None", "Incoming");
});
test("accepting reports Outgoing -> Friend for a cached user", async () => {
  client.users.getOrCreate("U2", apiUser("U2", "Outgoing"));
  await handleEvent(client, { type: "UserRelationship", user: apiUser("U2", "Friend"), status: "Friend" }, noop);
  expect(listener).toHaveBeenCalledWith(client.users.get("U2"), "Outgoing", "Friend");
  expect(client.users.get("U2")!.relationship).toBe("Friend");
});
test("an event that does not change the relationship emits nothing", async () => {
  client.users.getOrCreate("U3", apiUser("U3", "Friend"));
  await handleEvent(client, { type: "UserRelationship", user: apiUser("U3", "Friend"), status: "Friend" }, noop);
  expect(listener).not.toHaveBeenCalled();
});
test("removal to None keeps the user in the cache", async () => {
  client.users.getOrCreate("U4", apiUser("U4", "Friend"));
  await handleEvent(client, { type: "UserRelationship", user: apiUser("U4", "None"), status: "None" }, noop);
  expect(listener).toHaveBeenCalledWith(client.users.get("U4"), "Friend", "None");
  expect(client.users.has("U4")).toBe(true);
});
```

- [ ] **Step 2: Run** `scripts/dev/pi-web.sh unit src/lib/events`. Expected: FAIL (listener never called).
- [ ] **Step 3: Implement** the event type and handler change (≈10 lines in `v1.ts`).
- [ ] **Step 4: Run** the unit tests and `typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): emit userRelationshipChanged from the SDK` (keepers appended), push, `WATCH-CI`.

---

### Task 4: Snackbar with two actions

**Files:**
- Create: `components/ui/components/design/snackbarActions.ts`, `snackbarActions.test.ts`
- Modify (upstream): `components/ui/components/design/Snackbar.tsx`

**Interfaces:**
- Produces: `SnackbarItem` gains `secondaryAction?: string` and `onSecondaryAction?: () => void` (both optional; `show()` and every existing caller unchanged).
- Produces: `resolveSnackbarActions(item: Pick<SnackbarItem, "action" | "onAction" | "secondaryAction" | "onSecondaryAction">): { label: string; run: () => void }[]` — `[]` without `action`; one entry for `action` only; `[action, secondaryAction]` in that order when both. A `secondaryAction` without `action` is ignored.
- Rendering: with 0 or 1 entries the `mdui-snackbar` keeps upstream's `action` attribute path untouched. With 2, no `action` attribute; a `<div slot="action">` holds two `Button variant="text"` (from `./Button`), each calling its `run`, then closing the snackbar when `closeOnAction`. `show()` already defaults `autoCloseDelay` to 0 when `action` is set.

- [ ] **Step 1: Write the failing tests:**

```ts
test("no action -> no buttons", () => expect(resolveSnackbarActions({})).toEqual([]));
test("one action", () => {
  const onAction = vi.fn();
  const r = resolveSnackbarActions({ action: "Install", onAction });
  expect(r.map((a) => a.label)).toEqual(["Install"]); r[0].run(); expect(onAction).toHaveBeenCalledOnce();
});
test("two actions keep primary first and call the right handler", () => {
  const accept = vi.fn(), reject = vi.fn();
  const r = resolveSnackbarActions({ action: "Accept", onAction: accept, secondaryAction: "Reject", onSecondaryAction: reject });
  expect(r.map((a) => a.label)).toEqual(["Accept", "Reject"]);
  r[1].run(); expect(reject).toHaveBeenCalledOnce(); expect(accept).not.toHaveBeenCalled();
});
test("a secondary action alone is ignored", () =>
  expect(resolveSnackbarActions({ secondaryAction: "Reject", onSecondaryAction: vi.fn() })).toEqual([]));
```

- [ ] **Step 2: Run** `scripts/dev/pi-web.sh unit components/ui/components/design`. Expected: FAIL.
- [ ] **Step 3: Implement** the helper and the `Snackbar.tsx` change (type fields, provider passes them through, render branch).
- [ ] **Step 4: Run** unit + `typecheck` + `lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): snackbars can carry two actions` (keepers appended), push, `WATCH-CI`.

---

### Task 5: Friend request toasts, OS notification, desktop badge and flash

Upstream web never calls `window.native.setBadgeCount` (the desktop preload `desktop/src/world/window.ts` exposes it; nothing on the web side uses it), so this task wires it. `flashFrame` does not exist in upstream's preload; plan 5 adds it with the contract below, and until then the call is skipped.

**Files:**
- Create: `components/client/friendNotifications.ts`, `friendNotifications.test.ts`, `nativeBridge.ts`, `nativeBridge.test.ts`, `FriendNotificationsWorker.tsx`
- Modify (upstream): `src/Interface.tsx` (import and mount `<FriendNotificationsWorker />` next to `<NotificationsWorker />`)

**Interfaces:**
- Consumes: Task 3's `userRelationshipChanged`; Task 4's `secondaryAction`/`onSecondaryAction`.
- Produces (`friendNotifications.ts`):
  - `classifyRelationshipChange(previous: RelationshipStatus, next: RelationshipStatus): "incoming" | "accepted" | undefined` — `"incoming"` when `next === "Incoming"` and `previous !== "Incoming"`; `"accepted"` when `previous === "Outgoing" && next === "Friend"`; else `undefined`.
  - `computeBadgeCount(input: { incomingRequests: number; unreadConversations: number; serverMentions: number }): number` — the sum, never negative, `0` when all are `0`.
- Produces (`nativeBridge.ts`): `setDesktopBadge(count: number): void` and `flashDesktopFrame(flash: boolean): void`. Both no-ops when `window.native` is undefined; `flashDesktopFrame` also a no-op when `window.native.flashFrame` is not a function; neither throws. Typing: a local `type DabloNative = { setBadgeCount?(count: number): void; flashFrame?(flash?: boolean): void }` cast over `window.native` (upstream's global declaration in `settings/user/Native.tsx` cannot be merged, so it is not edited; this covers W13's typing need for these two calls, and the global typing rework stays with plan 5's desktop rows).
- Contract handed to plan 5: preload exposes `flashFrame(flash?: boolean)`; `true`/omitted starts flashing, `false` stops. The main process should also stop on window focus.
- Worker behaviour:
  - Incoming: `snackbar.show({ message: t\`${name} sent you a friend request\`, action: t\`Accept\`, onAction: () => user.addFriend(), secondaryAction: t\`Reject\`, onSecondaryAction: () => user.removeFriend(), closeOnAction: true, closeable: true })`; failures go to `snackbar.showError`. OS notification `new Notification(t\`Friend request\`, { body, icon: user.avatarURL, tag: \`friend-${user.id}\` })` only when `!document.hasFocus()`, `Notification.permission === "granted"` and `state.settings.desktopNotificationsState === "allowed"` (same gate as upstream's `NotificationsWorker`); clicking it focuses the window and navigates to `/friends`. `flashDesktopFrame(true)` when the document is not focused.
  - Accepted: `snackbar.show({ message: t\`${name} accepted your friend request\`, action: t\`Message\`, onAction: async () => navigate((await user.openDM()).path), closeOnAction: true, closeable: true })`; OS notification under the same gate.
  - `window` `focus` → `flashDesktopFrame(false)`.
  - Badge: a `createEffect` computing `computeBadgeCount` from `client().users` with `relationship === "Incoming"`, `state.ordering.orderedConversations(client()).filter((c) => c.unread).length` (the rail's own predicate in `src/interface/Sidebar.tsx`), and the sum over `client().servers` of `channel.mentions?.size` for channels where `!state.notifications.isChannelMuted(channel)` (the rail's mention count in `ServerList.tsx`), then `setDesktopBadge(count)`; `setDesktopBadge(0)` on cleanup.

- [ ] **Step 1: Write the failing tests.**

```ts
// friendNotifications.test.ts
test.each([
  ["None", "Incoming", "incoming"], ["Outgoing", "Friend", "accepted"],
  ["Incoming", "Friend", undefined], ["Friend", "None", undefined],
  ["Incoming", "Incoming", undefined], ["None", "Outgoing", undefined], ["Friend", "Blocked", undefined],
])("%s -> %s is %s", (p, n, want) => expect(classifyRelationshipChange(p, n)).toBe(want));
test("badge adds requests, unread conversations and mentions", () =>
  expect(computeBadgeCount({ incomingRequests: 2, unreadConversations: 1, serverMentions: 3 })).toBe(6));
test("badge is zero when nothing is pending", () =>
  expect(computeBadgeCount({ incomingRequests: 0, unreadConversations: 0, serverMentions: 0 })).toBe(0));

// nativeBridge.test.ts (vi.stubGlobal("window", ...))
test("no native bridge: both calls are silent no-ops", () => {
  vi.stubGlobal("window", {});
  expect(() => { setDesktopBadge(3); flashDesktopFrame(true); }).not.toThrow();
});
test("desktop without flashFrame still gets the badge", () => {
  const setBadgeCount = vi.fn(); vi.stubGlobal("window", { native: { setBadgeCount } });
  setDesktopBadge(4); flashDesktopFrame(true);
  expect(setBadgeCount).toHaveBeenCalledWith(4);
});
test("flashFrame receives start and stop", () => {
  const flashFrame = vi.fn(); vi.stubGlobal("window", { native: { flashFrame } });
  flashDesktopFrame(true); flashDesktopFrame(false);
  expect(flashFrame.mock.calls).toEqual([[true], [false]]);
});
```

- [ ] **Step 2: Run** `scripts/dev/pi-web.sh unit components/client`. Expected: FAIL.
- [ ] **Step 3: Implement** the two modules and the worker; mount it in `Interface.tsx`.
- [ ] **Step 4: Run** unit + `typecheck` + `lint`. Expected: PASS.
- [ ] **Step 5: W7 check (carry item touching `Interface.tsx`).** After Task 15's first deploy, look at the loading-screen screenshot. Only if the initial spinner is visibly off-centre on 0.18.3, carry W7 as its own commit `fix(web): centre the initial loading spinner` from `git show pre-refresh:web/packages/client/components/ui/styles.css` (the `#root:has(> mdui-circular-progress)` rule). W2 (disabled account) needs nothing: upstream's `Controller.ts` already throws ``t`This account is disabled.` ``.
- [ ] **Step 6: Commit** `feat(web): friend request toasts, desktop badge and frame flash` (keepers appended), push, `WATCH-CI`.

---

### Task 6: Add Friend live preview

**Files:**
- Create: `components/modal/modals/addFriend/lookupScheduler.ts`, `lookupScheduler.test.ts`, `LookupPreview.tsx`
- Modify (upstream): `components/modal/modals/AddFriend.tsx`

**Interfaces:**
- Consumes: Task 2's `client.users.lookupUser`.
- Produces:
  - `type LookupState<T> = { status: "idle" } | { status: "loading" } | { status: "found"; user: T } | { status: "not_found" } | { status: "error"; error: unknown }`
  - `isLookupReady(username: string, discriminator: string): boolean` — `username.trim().length > 0 && /^\d{4}$/.test(discriminator)`.
  - `createLookupScheduler<T>(opts: { lookup: (username: string, discriminator: string) => Promise<T | undefined>; onState: (state: LookupState<T>) => void; delayMs?: number /* default 300 */ }): { update(username: string, discriminator: string): void; dispose(): void }` — `update` cancels the pending timer; if not ready it emits `idle` and stops; else emits `loading` and schedules the lookup after `delayMs`; each lookup takes a request id and its result is dropped unless it is still the latest; `dispose` cancels the timer and invalidates in-flight requests.
  - `LookupPreview(props: { state: LookupState<User> })`: `found` → `Avatar` (`user.animatedAvatarURL`), `displayName`, `username#discriminator`; `not_found` → ``t`No user with that name and tag.` ``; `error` → ``t`Could not look up this user.` ``; `loading` → `CircularProgress`; `idle` → nothing.
- `AddFriend.tsx` edit: create the scheduler with `lookup: (u, d) => props.client.users.lookupUser(u.trim(), d)`, call `update` from a `createEffect` on `group.controls.username.value` and `group.controls.discriminator.value`, `onCleanup(dispose)`, render `<LookupPreview state={…} />` after `<Supporting>`. Submit, paste handling, validation and the Send button stay exactly upstream's (the preview does not gate Send).

- [ ] **Step 1: Write the failing tests** (`vi.useFakeTimers()`; `states` collects `onState` calls):

```ts
test("a partial tag never calls lookup", async () => {
  s.update("alice", "12"); await vi.advanceTimersByTimeAsync(1000);
  expect(lookup).not.toHaveBeenCalled(); expect(states.at(-1)).toEqual({ status: "idle" });
});
test("an empty username never calls lookup", async () => {
  s.update("   ", "1234"); await vi.advanceTimersByTimeAsync(1000); expect(lookup).not.toHaveBeenCalled();
});
test("typing within the debounce window looks up once, with the last value", async () => {
  s.update("alic", "1234"); await vi.advanceTimersByTimeAsync(100);
  s.update("alice", "1234"); await vi.advanceTimersByTimeAsync(300);
  expect(lookup).toHaveBeenCalledTimes(1); expect(lookup).toHaveBeenCalledWith("alice", "1234");
});
test("a slow earlier response does not overwrite a later one", async () => {
  // lookup("bob") resolves after lookup("carol")
  s.update("bob", "1111"); await vi.advanceTimersByTimeAsync(300);
  s.update("carol", "2222"); await vi.advanceTimersByTimeAsync(300);
  resolveCarol(carol); resolveBob(bob); await vi.runAllTimersAsync();
  expect(states.at(-1)).toEqual({ status: "found", user: carol });
});
test("undefined -> not_found, rejection -> error", async () => { /* two cases */ });
test("dispose drops an in-flight result", async () => {
  s.update("dave", "3333"); await vi.advanceTimersByTimeAsync(300); s.dispose(); resolveDave(dave);
  await vi.runAllTimersAsync(); expect(states.at(-1)).toEqual({ status: "loading" });
});
```

- [ ] **Step 2: Run** `scripts/dev/pi-web.sh unit components/modal`. Expected: FAIL.
- [ ] **Step 3: Implement** scheduler, preview and the `AddFriend.tsx` wiring.
- [ ] **Step 4: Run** unit + `typecheck` + `lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): live user preview in Add Friend` (keepers appended), push, `WATCH-CI`.

---

### Task 7: `/friends` is home

**Files:**
- Modify (upstream): `src/index.tsx`, `src/interface/navigation/servers/ServerList.tsx`, `src/interface/navigation/channels/HomeSidebar.tsx`

**Interfaces:**
- `index.tsx`: the catch-all `<Route path="/*" component={HomePage} />` becomes a component rendering `<Navigate href="/friends" />`; the `HomePage` import goes (so `Home.tsx` and its Donate button drop out of the bundle; the file itself stays, unused). `PWARedirect`, `SettingsRedirect` and `state.auth.popNextPath()` are untouched, so login still returns to the saved next path or the last active path, and only an empty history ends on `/friends`.
- `ServerList.tsx`: home entry `href="/app"` → `href="/friends"`; `navigateServer`'s `navigate("/app")` → `navigate("/friends")`.
- `HomeSidebar.tsx`: drop the separate `/app` Home button; the `/friends` button keeps its pending badge, gets icon `home` and label ``<Trans>Home</Trans>``.

- [ ] **Step 1: Write the e2e spec** `teststack/e2e/specs/home.spec.ts` (runs in Task 15):
  - `test("a fresh login lands on /friends")`: register, `login`; `expect(page).toHaveURL(/\/friends$/)`.
  - `test("a deep link survives login")`: signed out, `page.goto(\`/server/${serverId}\`)` → redirected to `/login`; log in; `expect(page).toHaveURL(new RegExp(\`/server/${serverId}\`))`.
  - `test("the rail Home button opens /friends")`: from a server page click the rail entry whose tooltip/aria-label is `Home` (or `You have N pending friend requests.`); URL ends `/friends`; `/app` also ends on `/friends`.
- [ ] **Step 2: Implement** the three edits.
- [ ] **Step 3: Run** `scripts/dev/pi-web.sh typecheck` and `lint`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(web): make /friends the home page` (keepers appended), push, `WATCH-CI`.

---

### Task 8: Friends empty state and Message quick action

**Files:**
- Create: `src/interface/friends/FriendsEmptyState.tsx`, `src/interface/friends/FriendQuickActions.tsx`
- Modify (upstream): `src/interface/Friends.tsx`

**Interfaces:**
- `FriendsEmptyState(props: { onAddFriend: () => void })`: `Symbol` `group` (48), ``<Trans>Your friends list is empty</Trans>``, ``<Trans>Add friends to start chatting!</Trans>``, a filled `Button` ``<Trans>Add Friend</Trans>`` calling `onAddFriend`.
- `FriendQuickActions(props: { user: User })`: one `IconButton` with `Symbol` `chat`, `aria-label` ``t`Message` ``, `onPress` → `navigate((await props.user.openDM()).path)`, errors to `useModals().showError`; stops propagation so the row's profile click does not fire. Shown on hover/focus-within of the row. No call button.
- `Friends.tsx`: `People` gains optional `emptyState?: JSX.Element` (rendered instead of "Nobody here right now!" when set); the `online` and `all` pages pass `<FriendsEmptyState …/>` only when `lists().friends.length === 0`; `Entry` renders `<FriendQuickActions user={local.user} />` when `local.user.relationship === "Friend"`. Use `splitProps` for the new props.

- [ ] **Step 1: Write the e2e scenarios** into `teststack/e2e/specs/friend-requests.spec.ts` (Task 15 runs them):
  - `test("a new user sees the empty state with Add Friend")`: `/friends` shows `Your friends list is empty`; clicking `Add Friend` opens the dialog titled `Add a new friend`.
  - `test("Message quick action opens the DM")`: after A and B are friends, A hovers B's row and clicks `Message`; URL matches `/channel/`. The page has no button named `Call` or `Start voice call`.
- [ ] **Step 2: Implement.** **Step 3: Run** `typecheck` + `lint`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(web): friends empty state and Message quick action` (keepers appended), push, `WATCH-CI`.

---

### Task 9: Invite to Server submenu

**Files:**
- Create: `components/app/menus/inviteToServer.ts`, `inviteToServer.test.ts`, `InviteToServerSubMenu.tsx`
- Modify (upstream, shared with plan 3): `components/app/menus/UserContextMenu.tsx` — one import and one block inserted directly after the "Social: friend requests" `<Show>` (≈line 598), away from the screen-share block plan 3 edits.

**Interfaces:**
- Produces: `filterInviteTargets<T extends { id: string; name: string }>(servers: T[], query: string, limit = 10): T[]` — case-insensitive substring on trimmed `query`, sorted by `name.localeCompare`, capped at `limit`.
- `InviteToServerSubMenu(props: { user: User })`: ported as-is from `git show pre-refresh:web/packages/client/components/app/menus/InviteToServerSubMenu.tsx` with these conversions: eligible servers are `client().servers` with some `channel.havePermission("InviteOthers")`; `showToast(…, "error")` → `useSnackbar().show({ message, closeable: true })`; `MdCheck` → `<Symbol size={20}>check</Symbol>`; the URL comes from `getInviteLink(invite._id, useInstance())` (exported by `components/modal/modals/CreateInvite.tsx`) instead of `CONFIGURATION.IS_STOAT`; `@lingui/solid/macro`; the target is `props.user` (no re-lookup by id). Flow per click: first channel in `server.orderedChannels` with `InviteOthers` → `channel.createInvite()` → `props.user.openDM()` → `dm.sendMessage(link)` → mark sent (check icon); one send at a time; search box when more than 5 servers.
- `UserContextMenu.tsx` block: `<Show when={!props.user.self && !props.user.bot && props.user.relationship !== "Blocked" && props.user.relationship !== "BlockedOther"}>` `<ContextMenuSubMenu icon={<Symbol size={16}>group_add</Symbol>} buttonContent={<Trans>Invite to Server</Trans>}><InviteToServerSubMenu user={props.user} /></ContextMenuSubMenu></Show>`.

- [ ] **Step 1: Write the failing tests:**

```ts
const s = [{ id: "1", name: "beta" }, { id: "2", name: "Alpha" }, { id: "3", name: "gamma" }];
test("sorts by name", () => expect(filterInviteTargets(s, "").map((x) => x.id)).toEqual(["2", "1", "3"]));
test("filters case-insensitively and trims", () => expect(filterInviteTargets(s, "  ALP ").map((x) => x.id)).toEqual(["2"]));
test("caps the list", () => expect(filterInviteTargets(Array.from({ length: 15 }, (_, i) => ({ id: `${i}`, name: `s${i}` })), "")).toHaveLength(10));
test("no match -> empty", () => expect(filterInviteTargets(s, "zzz")).toEqual([]));
```

- [ ] **Step 2: Run** `scripts/dev/pi-web.sh unit components/app/menus`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** unit + `typecheck` + `lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): Invite to Server submenu in the user context menu` (keepers appended), push, `WATCH-CI`.

---

### Task 10: Instance Admin page and create-invite modal

CI-testable without plan 2; behaviour on the stack needs plan 2's `/admin/invites` deployed.

**Files:**
- Create: `components/app/interface/settings/admin/inviteStatus.ts`, `inviteStatus.test.ts`, `RegistrationInvites.tsx`; `components/modal/modals/registrationInvitePayload.ts`, `registrationInvitePayload.test.ts`, `CreateRegistrationInvite.tsx`
- Modify (upstream): `components/modal/types.ts` (union member), `components/modal/modals.tsx` (import + `case`), `components/app/interface/settings/UserSettings.tsx` (render `case` + category)

**Interfaces:**
- Consumes: Task 2's `RegistrationInvite`, `DataCreateRegistrationInvite`, `Client` methods.
- Produces: `inviteStatus(invite: RegistrationInvite, now: Date): "revoked" | "expired" | "used_up" | "active"` — precedence revoked > expired (`expires_at` ≤ `now`) > used_up (`max_uses !== undefined && times_used >= max_uses`) > active.
- Produces: `buildInvitePayload(input: { code: string; maxUses: string; expiresAt: string }, now: Date): { ok: true; data: DataCreateRegistrationInvite } | { ok: false; field: "code" | "maxUses" | "expiresAt" }` — empty fields omitted; `code` trimmed and matching `/^[a-zA-Z0-9_-]{3,64}$/` (server's `RE_INVITE_CODE`); `maxUses` a positive integer string; `expiresAt` a `datetime-local` value interpreted in local time, must be after `now`, sent as `new Date(value).toISOString()`.
- Modal type: `{ type: "create_registration_invite"; client: Client }`. The modal (`Dialog` + `Form2.TextField`s `code` / `maxUses` `type="number"` / `expiresAt` `type="datetime-local"`, `helper` texts as the old modal) calls `buildInvitePayload`; on `ok: false` marks that field invalid with a translated message; on success `client.createRegistrationInvite`, then `queryClient.invalidateQueries({ queryKey: ["admin", "registration-invites"] })` and closes; server errors → `showError`.
- Page `RegistrationInvites` (port of `git show pre-refresh:…/settings/admin/RegistrationInvites.tsx`, `Symbol` icons `add`, `content_copy`, `block`): `useQuery` key `["admin", "registration-invites"]` over `listRegistrationInvites()`; `DataTable` columns Code (copy button), Status (``Active``/``Expired``/``Used up``/``Revoked`` from `inviteStatus`), Uses (`times_used / max_uses` or `∞`), Claimed by (claimant names via `useUser(claim.user_id)` joined with commas, each with a `Time` tooltip of `claimed_at`; `—` when none), Created by, Expires (`Time` or ``Never``), and a Revoke button (hidden when already revoked) calling `revokeRegistrationInvite` then invalidating the query. Revoked rows stay listed (soft revoke).
- `UserSettings.tsx`: category `{ title: <Trans>Instance Admin</Trans>, hidden: !client().user?.privileged, entries: [{ id: "invite-codes", icon: <Symbol size={20}>vpn_key</Symbol>, title: <Trans>Registration Invites</Trans> }] }` placed after "Client Settings"; `case "invite-codes": return <RegistrationInvites />;`. (`privileged` arrives with the session; a user promoted while logged in sees the section after a reload.)

- [ ] **Step 1: Write the failing tests** (`now = new Date("2026-12-06T12:00:00Z")`, `base` = an active invite with `times_used: 0`):

```ts
test("revoked wins over everything", () => expect(inviteStatus({ ...base, revoked: true, expires_at: "2020-01-01T00:00:00Z", max_uses: 1, times_used: 1 }, now)).toBe("revoked"));
test("expired at the boundary", () => expect(inviteStatus({ ...base, expires_at: "2026-12-06T12:00:00Z" }, now)).toBe("expired"));
test("used up", () => expect(inviteStatus({ ...base, max_uses: 2, times_used: 2 }, now)).toBe("used_up"));
test("no limits is active", () => expect(inviteStatus(base, now)).toBe("active"));

test("all empty -> empty payload", () => expect(buildInvitePayload({ code: "", maxUses: "", expiresAt: "" }, now)).toEqual({ ok: true, data: {} }));
test("code trimmed and validated", () => {
  expect(buildInvitePayload({ code: " friends-2026 ", maxUses: "", expiresAt: "" }, now)).toEqual({ ok: true, data: { code: "friends-2026" } });
  expect(buildInvitePayload({ code: "a!", maxUses: "", expiresAt: "" }, now)).toEqual({ ok: false, field: "code" });
});
test.each(["0", "-1", "1.5", "abc"])("max uses %s rejected", (v) =>
  expect(buildInvitePayload({ code: "", maxUses: v, expiresAt: "" }, now)).toEqual({ ok: false, field: "maxUses" }));
test("local expiry becomes UTC ISO", () => {
  const r = buildInvitePayload({ code: "", maxUses: "3", expiresAt: "2026-12-07T09:30" }, now);
  expect(r).toEqual({ ok: true, data: { max_uses: 3, expires_at: new Date("2026-12-07T09:30").toISOString() } });
});
test("past expiry rejected", () => expect(buildInvitePayload({ code: "", maxUses: "", expiresAt: "2026-12-01T00:00" }, now)).toEqual({ ok: false, field: "expiresAt" }));
```

- [ ] **Step 2: Run** `scripts/dev/pi-web.sh unit components/app/interface/settings/admin components/modal`. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers, modal, registry entries, page and settings category.
- [ ] **Step 4: Run** unit + `typecheck` + `lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): Instance Admin page for registration invites` (keepers appended), push, `WATCH-CI`.

---

### Task 11: Sign-up auto-login (W1), invite error strings, MFA cancel

**Files:**
- Create: `components/auth/src/flows/signupAutoLogin.ts`, `signupAutoLogin.test.ts`
- Modify (upstream): `components/auth/src/flows/FlowCreate.tsx` (the post-create branch only), `components/auth/src/flows/Form.tsx` (the submit `catch`), `components/i18n/errors.tsx` (three `case`s)

**Interfaces:**
- Produces: `shouldAutoLogin(input: { emailVerification: boolean; inviteOnly: boolean; invite: string | undefined }): boolean` — `!emailVerification || (inviteOnly && !!invite?.trim())`.
- Produces: `isCancelledLogin(error: unknown): boolean` — `error === "Cancelled"` (what `Controller.ts` throws when the MFA dialog is dismissed).
- Produces: `isUnverifiedAccount(error: unknown): boolean` — true for `{ type: "UnverifiedAccount" }` and for a JSON string of it.
- `FlowCreate.tsx`: the form stays upstream's. After `api.post("/auth/account/create", …)`: if `shouldAutoLogin({ emailVerification: config.features.email, inviteOnly: config.features.invite_only, invite })` then `await login({ email, password }, modals)` and `navigate("/login/auth", { replace: true })` (upstream's existing branch, widened); if that login rejects with `isUnverifiedAccount`, fall back to upstream's `setFlowCheckEmail(email); navigate("/login/check", { replace: true })`. No password in router state.
- `Form.tsx`: in the submit `catch`, `if (isCancelledLogin(err)) return;` before `setError`/`flashError`.
- `errors.tsx` cases: `InvalidInvite` → ``t`This invite code is invalid, expired or has no uses left.` ``; `MissingInvite` → ``t`An invite code is required to sign up.` ``; `Blacklisted` → ``t`This email address cannot be used to sign up.` ``.
- Dependency on plan 2: the invite branch logs the user straight in only if plan 2 creates invited accounts as verified when email verification is on. If it does not, the fallback shows the check-email screen (upstream's behaviour). The test stack has no SMTP, so on the stack both branches log in.

- [ ] **Step 1: Write the failing tests:**

```ts
test.each([
  [false, false, undefined, true], [false, true, "abc", true],
  [true, true, "abc", true], [true, true, "  ", false], [true, true, undefined, false], [true, false, "abc", false],
])("email=%s inviteOnly=%s invite=%s -> %s", (emailVerification, inviteOnly, invite, want) =>
  expect(shouldAutoLogin({ emailVerification, inviteOnly, invite })).toBe(want));
test("cancelled MFA is recognised", () => { expect(isCancelledLogin("Cancelled")).toBe(true); expect(isCancelledLogin({ type: "InvalidCredentials" })).toBe(false); });
test("unverified in both shapes", () => {
  expect(isUnverifiedAccount({ type: "UnverifiedAccount" })).toBe(true);
  expect(isUnverifiedAccount('{"type":"UnverifiedAccount"}')).toBe(true);
  expect(isUnverifiedAccount({ type: "InvalidInvite" })).toBe(false);
});
```

- [ ] **Step 2: Run** `scripts/dev/pi-web.sh unit components/auth`. Expected: FAIL. **Step 3: Implement.** **Step 4: Run** unit + `typecheck` + `lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): auto-login after invited sign-up, invite error messages, quiet MFA cancel` (keepers appended), push, `WATCH-CI`.

---

### Task 12: Settings layout and admin-panel removal

**Files:**
- Create: `components/app/interface/settings/user/appearance/CompactModeOption.tsx`
- Modify (upstream): `components/app/interface/settings/UserSettings.tsx` (Donate entry), `settings/user/Advanced.tsx`, `settings/user/appearance/AppearanceMenu.tsx` (one line), `components/state/stores/Settings.ts`, `components/app/menus/UserContextMenu.tsx` (shared with plan 3), `ServerContextMenu.tsx`, `ChannelContextMenu.tsx`, `MessageContextMenu.tsx`, `menus/shared/GifboxContextMenu.tsx`

**Interfaces:**
- `CompactModeOption()`: `Checkbox` bound to `appearance:compact_mode` with ``<Trans>Compact mode</Trans>``; rendered in `AppearanceMenu` under the "Chat Input" title, before "Show send message button".
- `Advanced.tsx`: the compact-mode and admin-panel checkboxes go; "Show 'copy ID' in context menus" becomes ``<Trans>Show 'copy ID' in context menus</Trans>``; experiments list unchanged.
- `UserSettings.tsx`: only the `https://ko-fi.com/stoatchat` Donate entry is removed. "Stoat" group (My Bots, Feedback), What's New, Source Code and Advanced stay where upstream has them. No developer-mode switch.
- `Settings.ts`: `advanced:admin_panel` removed from `SettingsDefinition`, `EXPECTED_TYPES` and `default()`. Stored values are dropped by `clean()` (unknown keys are not copied).
- Menus: each `openAdminPanel` function and its `<Show when={…admin_panel}>` button go. `UserContextMenu` divider condition becomes `advanced:copy_id` alone; `ServerContextMenu`'s divider guarded by `admin_panel && copy_id` goes; `GifboxContextMenu` loses its `Gifbox Admin Panel` button and, if then unused, its `useState`/`Show`/`gifboxAdminUrl` imports (`gifboxAdminUrl` itself stays in `common/lib/gifbox.ts`).

- [ ] **Step 1: Write the e2e specs** (run in Task 15). `settings.spec.ts`:
  - `test("sidebar is upstream's minus Donate")`: open settings; visible `My Bots`, `Feedback`, `Advanced`, `Source Code`; count of `Donate` and `Subscriptions` is 0.
  - `test("compact mode lives in Appearance and persists")`: Appearance shows checkbox `Compact mode`; check it, close and reopen settings, still checked; Advanced page has no `Compact mode` and no text matching `/admin panel/i`, and shows `Show 'copy ID' in context menus`.
  `removals.spec.ts`:
  - `test("no Admin Panel entry in any context menu")`: with `advanced:copy_id` enabled, open the context menus of a user (member list), a server (rail), a channel (sidebar) and a message; none contains `Admin Panel`.
- [ ] **Step 2: Verify in source:** `grep -rn 'advanced:admin_panel\|stoatinternal\|ko-fi.com' web/packages/client/components web/packages/client/src | grep -v '/catalogs/' | grep -v 'src/interface/Home.tsx'`. Expected: no output (`Home.tsx` is unrouted since Task 7).
- [ ] **Step 3: Implement.** **Step 4: Run** `typecheck` + `lint` + `unit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): simplify settings and remove admin panel links` (keepers appended), push, `WATCH-CI`.

---

### Task 13: Remove Stripe and the subscriptions UI

**Files:**
- Delete (upstream): `components/app/interface/settings/user/subscriptions/EditSubscription.tsx`, `EditSubscriptionJoinFlow.tsx`, `index.ts`
- Modify (upstream): `components/app/interface/settings/UserSettings.tsx` (import, `case "subscribe"`, the "Subscriptions" category), `web/packages/client/package.json` (`@stripe/stripe-js`, `solid-stripe`), `web/pnpm-lock.yaml` (regenerated)

- [ ] **Step 1: Edit** the files above. Nothing else imports Stripe (`grep -rln stripe web/packages/client --exclude-dir=node_modules --exclude-dir=catalogs` lists only these).
- [ ] **Step 2: Regenerate the lockfile:** `scripts/dev/pi-web.sh lock`. Verify `git diff --stat web/pnpm-lock.yaml` shows deletions only around `@stripe/stripe-js` and `solid-stripe`: `git diff web/pnpm-lock.yaml | grep -c '^+[^+]'` prints `0` (a few `+` lines from re-sorted importers are acceptable only if they name no new package).
- [ ] **Step 3: Run** `scripts/dev/pi-web.sh install` (frozen) and `typecheck`. Expected: PASS.
- [ ] **Step 4: Commit** `chore(web): remove Stripe and the subscriptions UI` (keepers appended, including the three deleted paths), push, `WATCH-CI`.

---

### Task 14: dablo web brand assets

`scripts/copyAssets.mjs` merges `packages/client/assets/` (brand) over `scripts/assets_fallback/` per file. The fallback wordmark is the 500×94 white Revolt mark that upstream's 160-px layout truncates to "Revo". The only web brand files dablo has are `desktop/assets/web/*` (restored from the old private assets submodule; the wordmark is the 510×301 Stoat mark). Putting them at `web/packages/client/assets/web/` adds files without editing any upstream file; upstream's `web/Dockerfile` copies `packages/` and runs `copyAssets.mjs`, so the image picks them up with no workflow change.

**Files:**
- Create: `web/packages/client/assets/web/{android-chrome-192x192.png,android-chrome-512x512.png,icon.ico,masking-512x512.png,monochrome.svg,wordmark.svg}` (copies of `desktop/assets/web/*`)

- [ ] **Step 1: Write the e2e check** in `removals.spec.ts`: `test("brand wordmark is the full mark")`: on `/login`, `page.locator('svg[viewBox="0 0 510 301"]').first()` is visible and no `svg[viewBox="0 0 500 94"]` exists.
- [ ] **Step 2: Copy** `cp desktop/assets/web/* web/packages/client/assets/web/`; verify `cmp` for each file.
- [ ] **Step 3: Verify** with `scripts/dev/pi-web.sh typecheck` that its log contains `Configured Stoat assets with whitelabel fallback: … 6 overridden by brand`.
- [ ] **Step 4: Commit** `feat(web): ship dablo's web brand assets` (keepers: `packages/client/assets/` is already excluded by the tree test; nothing to append), push, `WATCH-CI` and the `Docker: Web` run.

---

### Task 15: Scripted scenarios on the Pi (no plan-2 dependency)

**Files:**
- Create: `teststack/e2e/lib/social.ts`, `teststack/e2e/lib/fakeNative.ts`, the spec files named in Tasks 7, 8, 12, 14 plus `add-friend.spec.ts`, `invite-to-server.spec.ts`
- Modify: `teststack/e2e/lib/session.ts` (shared with plans 2 and 3: `registerUser` invite option, only if plan 2 has not added it)

**Interfaces:**
- `registerUser(page: Page, name: string, opts?: { invite?: string }): Promise<Credentials>` — fills `mdui-text-field[name="invite"]` when `opts.invite` is set.
- `lib/social.ts`:
  - `apiAs(page: Page): Promise<{ token: string; get<T>(path: string): Promise<T>; post<T>(path: string, body?: unknown): Promise<T>; del(path: string): Promise<void> }>` (token from `sessionToken(page)`, requests via `page.request` against `/api`).
  - `whoAmI(page: Page): Promise<{ id: string; username: string; discriminator: string }>` (`GET /users/@me`).
  - `inviteOnly(request: APIRequestContext): Promise<boolean>` (`GET /api/` → `features.invite_only`).
  - `registerFresh(page: Page, name: string): Promise<Credentials>` — when `inviteOnly`, first obtains a one-use code by logging in as `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD` over the API and `POST /admin/invites { max_uses: 1 }` (fails with a clear message if those variables are unset); then `registerUser`. Every spec below registers through `registerFresh`, so the suite runs with `invite_only` either way.
  - `makeFriends(a: Page, b: Page): Promise<void>` (A `POST /users/friend { username: "<b>#<tag>" }`, B `PUT /users/<a id>/friend`).
  - `lookupDeployed(page: Page): Promise<boolean>` (see Step 2).
- `lib/fakeNative.ts`: `installFakeNative(context: BrowserContext): Promise<void>` — init script defining `window.native` (`versions.*` returning `"e2e"`, `minimise/maximise/close/onceScreenPicker/screenPickerCallback` no-ops, `setBadgeCount(n)` and `flashFrame(f)` pushing to `window.__nativeCalls`), `window.desktopConfig` (`get: () => ({ customFrame: false, windowState: { isMaximised: false } })`, `set`, `getAutostart: async () => false`, `setAutostart: async (v) => v`), and `document.hasFocus = () => false`.

- [ ] **Step 1: Write `friend-requests.spec.ts`** (plus Task 8's two tests):
  - `test("incoming request toast: Accept makes them friends")`: B has `installFakeNative`; A sends B a request over the API; on B the snackbar shows `<A> sent you a friend request` with buttons `Accept` and `Reject`; click `Accept`; within 15 s `GET /users/<A>` from B has `relationship: "Friend"`. On A the snackbar `<B> accepted your friend request` appears; clicking `Message` lands A on `/channel/…`.
  - `test("Reject declines the request")`: C → B request, B clicks `Reject`; `GET /users/<C>` from B has `relationship: "None"`; B's `/friends` Pending page lists nobody.
  - `test("badge counts the request and drops after accepting; frame flashes and stops")`: on B, `window.__nativeCalls` contains `setBadgeCount(n ≥ 1)` after the request and a later `setBadgeCount(0)` after Accept; it contains `flashFrame(true)`; after `page.evaluate(() => window.dispatchEvent(new Event("focus")))` it contains `flashFrame(false)`.
  - `test("no toast for a request I sent")`: A sends to D; A's page shows no snackbar containing `sent you a friend request`.
- [ ] **Step 2: Write `add-friend.spec.ts`** (needs plan 2's `/users/lookup`; skipped with `test.skip(!(await lookupDeployed(page)), "plan 2 lookup endpoint not deployed")`. `lookupDeployed(page)` in `lib/social.ts` looks up the page's own `username`/`discriminator` and returns true only on 200 with the page's own `_id`; a 404 is not a usable probe, because before plan 2 the path falls through to upstream's `GET /users/{target}` and a missing user is also a 404):
  - `test("preview shows the right user only once the tag is complete")`: record `page.on("request")` URLs containing `/users/lookup`; type B's username and `12`; wait 1 s; count is 0 and no preview row; type the remaining two digits; within 3 s exactly 1 request, and the dialog shows B's username and `#<tag>`.
  - `test("unknown name shows not found")`: `nobody-<suffix>` + `0000` → `No user with that name and tag.`
  - `test("Send Request still submits as upstream")`: click `Send Request`; B's `GET /users/<A>` is `Incoming`.
- [ ] **Step 3: Write `invite-to-server.spec.ts`:** `test("invite a friend to a server from their context menu")`: A creates a server (`createServerWithVoiceChannel`), A and B are friends; A right-clicks B in `/friends`, opens `Invite to Server`, clicks the server name; the check icon appears; B's DM with A has a last message (`GET /channels/<dm>/messages?limit=1`) matching `/\/invite\/[A-Za-z0-9]+$/`; `joinServer(b, <that code>)` succeeds and `GET /servers/<id>/members` lists B.
- [ ] **Step 4: Write `removals.spec.ts` bundle test:** `test("built bundle has no admin panel, Stripe or Donate links")`: fetch `/`, collect every `script[src]` and `link[rel=modulepreload]` asset, fetch each, assert none contains `admin.stoatinternal.com`, `ko-fi.com/stoatchat` or `js.stripe.com`.
- [ ] **Step 5: Deploy the branch build.** After `Docker: Web` succeeds for the head commit: `teststack/deploy.sh --tag sha-<full sha>` (server images stay at whatever plan 2 last deployed; if plan 2 has deployed nothing yet, the default `refresh` tag). Check from the Mac: `curl -sS --resolve dablo-test.kildall.ar:443:10.0.10.91 https://dablo-test.kildall.ar/ | grep -c 'assets/'` > 0.
- [ ] **Step 6: Run** `teststack/e2e/run.sh --project=chromium specs/home.spec.ts specs/friend-requests.spec.ts specs/add-friend.spec.ts specs/invite-to-server.spec.ts specs/settings.spec.ts specs/removals.spec.ts` (if the stack already runs `invite_only=true`, write `make-admin.sh` from Task 16's Interfaces first and `eval "$(teststack/e2e/make-admin.sh)"` so `registerFresh` can mint invites). Expected: all pass (add-friend skipped only before plan 2). Then `--project=firefox` for `home`, `friend-requests`, `settings`. Expected: pass.
- [ ] **Step 7: Look at the screenshots** in `teststack/e2e/test-results/` for the toast, preview, empty state and admin-less menus; confirm they show what the assertions claim (two snackbar buttons, not one).
- [ ] **Step 8: Prove two checks can fail:** deploy the previous web image (`sha-` of the commit before Task 5) and rerun `friend-requests.spec.ts`: the Accept test fails; redeploy the head.
- [ ] **Step 9: Commit** `test(teststack): social, settings and removal scenarios`.

---

### Task 16: Invite and admin scenarios (depends on plan 2)

Needs plan 2's images deployed on the Pi with `invite_only = true` (plan 2 makes `teststack/Revolt.toml.tmpl`'s value switchable) and plan 2's admin CLI (`./revolt-delta admin user promote <id>`, `admin invite create --code C --max-uses N`).

**Files:**
- Create: `teststack/e2e/make-admin.sh`, `teststack/e2e/specs/admin-invites.spec.ts`, `teststack/e2e/specs/signup.spec.ts`
- Modify: `teststack/README.md` (how to run these)

**Interfaces:**
- `teststack/e2e/make-admin.sh`: from the Mac, (1) `ssh dietpi@10.0.10.4 docker exec dablotest_api ./revolt-delta admin invite create --code e2e-admin-<suffix> --max-uses 1`; (2) `curl --resolve dablo-test.kildall.ar:443:10.0.10.91` `POST /api/auth/account/create` (email `e2e-admin-<suffix>@example.invalid`, random password, that invite), `POST /api/auth/session/login`, `POST /api/onboard/complete { username: "e2e-admin-<suffix>" }`, `GET /api/users/@me` for the id; (3) `ssh … docker exec dablotest_api ./revolt-delta admin user promote <id>`; (4) prints `export E2E_ADMIN_EMAIL=… E2E_ADMIN_PASSWORD=…` on stdout and nothing secret on stderr. Usage: `eval "$(teststack/e2e/make-admin.sh)"`. Refuses to run unless `GET /api/` reports `invite_only: true`.

- [ ] **Step 1: Confirm the stack:** `curl -sS --resolve dablo-test.kildall.ar:443:10.0.10.91 https://dablo-test.kildall.ar/api/ | jq .features.invite_only` prints `true`; otherwise stop and wait for plan 2. Then `eval "$(teststack/e2e/make-admin.sh)"`.
- [ ] **Step 2: Write `admin-invites.spec.ts`:**
  - `test("a normal user has no Instance Admin and gets NotPrivileged")`: `registerFresh`; settings sidebar has no `Instance Admin` / `Registration Invites`; `GET /admin/invites` with that token fails with body `type: "NotPrivileged"`.
  - `test("admin creates an invite, it is used, then revoked")`: log in as `E2E_ADMIN_*`, reload, open `Registration Invites`; `Create Invite` with code `e2e-inv-<suffix>`, max uses `2`, expiry tomorrow 12:00; row shows `Active` and `0 / 2`. A fresh context registers with `registerUser(page, "invitee", { invite: code })` and reaches the app without a check-email screen (W1). Admin reloads: `1 / 2` and the invitee's username under Claimed by. Admin clicks Revoke: row shows `Revoked` and stays listed. Another fresh context tries to register with the same code: `This invite code is invalid, expired or has no uses left.` is visible and the URL still matches `/login/create`.
  - `test("bad input is caught before the server")`: in the modal, code `a!` marks the code field invalid; max uses `0` marks max uses invalid; no request to `/admin/invites` is sent (request listener).
- [ ] **Step 3: Write `signup.spec.ts`:** `test("sign-up without an invite shows the translated MissingInvite message")`: submit email and password with an empty invite field; `An invite code is required to sign up.` is visible; no text `Uncaught Stoat error`. (MFA cancel is covered by Task 11's unit test; the stack has no MFA accounts.)
- [ ] **Step 4: Run** `teststack/e2e/run.sh --project=chromium specs/admin-invites.spec.ts specs/signup.spec.ts` and then the whole Task 15 set again under `invite_only=true`. Expected: all pass.
- [ ] **Step 5: Record** in `teststack/README.md` the `make-admin.sh` usage and that each run leaves one privileged test account in the copy (deleted with the stack in plan 6).
- [ ] **Step 6: Commit** `test(teststack): registration invite and admin scenarios`.

---

## Parallelism and dependencies

- Task 1 first (every later commit appends to its keeper list). Then three independent tracks: **A** Tasks 2 → 6 → 10; **B** Tasks 3 + 4 → 5; **C** Tasks 7, 8, 9, 11, 14 (any order). Tasks 12 and 13 can run anywhere after Task 7 but never concurrently with Task 10 (all three edit `UserSettings.tsx`); Task 9 and Task 12 both edit `UserContextMenu.tsx` (sequence them).
- Plan 2 is needed for behaviour only: Task 6's preview on the stack (`/users/lookup`), Task 10's page on the stack (`/admin/invites`), Task 11's invite branch, and all of Task 16 (`invite_only=true`, admin CLI). All CI work can land before plan 2.

## Done when

- `bats -r tests` passes (keepers, catalogs untouched, pi-web guards) and `Upstream test suites` is green on the head of `upstream-refresh`.
- Every path in `git diff --name-only $WEB_REF HEAD:web` outside the plumbing is in `scripts/refresh/web-keepers.txt`, each from a named commit of this plan or plan 3.
- Tasks 15 and 16 specs pass on Chromium against the Pi stack with `invite_only=true`, and the Firefox subset passes.
- The roadmap's carried-forward plan-4 item (wordmark "Revo") is closed by Task 14's check.
