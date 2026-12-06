# Refresh 2: Server keepers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-add dablo's server-side keepers on pristine stoatchat v0.16.5: registration-invite rules inside upstream's sign-up handler (atomic claim), `/admin/invites`, the admin CLI, `GET /users/lookup` with its own rate-limit bucket, and absolute autumn redirects. Server tests pass in CI and the invite scenarios pass on the Pi test stack.

**Architecture:** Each keeper is one self-contained commit inside `server/`. New behaviour lives in new files (a `registration_invites` model in the database crate, `routes/admin/`, `cli.rs`, `lookup_user.rs`, autumn `redirect.rs`). Upstream files get only the lines that wire those in. The invite claim is a reservation: one conditional MongoDB update increments `times_used` only if the invite is unrevoked, unexpired and below `max_uses`. The claim record is pushed once the account exists, and the reservation is released if sign-up fails.

**Tech Stack:** Rust 1.92 (Rocket 0.5 for delta, Axum for autumn), MongoDB and the reference DB, cargo-nextest via `mise test` in GitHub Actions, bats, bash, Playwright on the Pi test stack.

**Spec:** `docs/superpowers/specs/2026-12-05-upstream-refresh-design.md` (rows "Registration invites, admin, login", "Friends and social: `GET /users/lookup`", "Voice engine: token lifetime", "Settings, removals, build: autumn, `voso_legacy`", section "Additions after plan 1 started"); owner decisions and Server section of `docs/superpowers/specs/2026-12-05-unlisted-changes.md`; roadmap `docs/superpowers/plans/2026-12-05-upstream-refresh-roadmap.md` ("Carried forward: Plan 2").

## Global Constraints

- Branch `upstream-refresh` only. Never push to `main`; merging is a release event (plan 6).
- Nothing is pushed as `ghcr.io/kildall/dablo-*:latest`. Branch builds publish `sha-<sha>` and `refresh` only.
- Never run the `Desktop` workflow (on `main` it creates a draft release).
- The live stack (Colima VM, `/opt/compose/dablo`, `/opt/stacks/dablo`) is read-only. Read `~/docker/CLAUDE.md` before any command on the VM. This plan has no step on the VM.
- Pi (`ssh dietpi@10.0.10.4`): read `~/docker/pi/CLAUDE.md` first. Never check macvlan IPs from the Pi host shell; check from the Mac. No host-published ports. `scp` is broken; use rsync or an ssh pipe.
- The Pi test stack is shared with plans 3 and 4. When this plan finishes, leave it on the `refresh` images with `invite_only = false`.
- Secrets never go into git, logs or task reports. The test stack must stay unable to reach real users (no SMTP, pushd, tunnel or Sentry); `bats -r tests` guards this.
- Banner rules (`CLAUDE.md`): inside `server/`, change nothing except in this plan's named commits. Never bump `server/version.txt` or any release-please manifest; the "Versioning" section is suspended on this branch.
- Every change inside `server/` is its own commit, named for one feature. Prefer new files; the upstream files this plan edits are exactly these: `crates/core/database/src/models/mod.rs`, `crates/core/database/src/drivers/reference.rs`, `crates/delta/src/routes/account/create_account.rs`, `crates/delta/src/routes/mod.rs`, `crates/delta/src/main.rs`, `crates/delta/src/routes/users/mod.rs`, `crates/delta/src/util/ratelimits.rs`, `crates/services/autumn/src/main.rs`, `crates/services/autumn/src/api.rs`, `Revolt.toml`, `crates/core/config/Revolt.toml` (all under `server/`). No `Cargo.toml` or `Cargo.lock` changes: the Docker build uses `--locked` and there is no local toolchain to regenerate the lockfile. So the CLI parses its arguments by hand instead of using `clap`.
- Commits: Conventional Commits, each ending with the trailer `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- No web or SDK changes. The Instance Admin UI, the create-invite modal and the auth error strings are plan 4.
- Voice token lifetime: take upstream's 10 s. Upstream's `voice_client.rs` already says 10 s, so this plan changes nothing on the server for it. Plan 3 tests reconnects with it.
- Do not change upstream's `account_invites` model, ops or collection.

## How tests run

There is no Rust toolchain on the Mac. Server tests run in the `server` job of `.github/workflows/checks.yml` (workflow name **Upstream test suites**). That job runs `mise test` twice, with `TEST_DB=REFERENCE` and with `TEST_DB=MONGODB`. **CI loop**, used by every server task:

```bash
git push origin upstream-refresh
sha=$(git rev-parse HEAD)
until run=$(gh run list --workflow checks.yml --branch upstream-refresh --json databaseId,headSha \
  -q ".[] | select(.headSha==\"$sha\") | .databaseId" | head -1) && [ -n "$run" ]; do sleep 10; done
gh run watch "$run" --exit-status; echo "exit=$?"
gh run view "$run" --log | grep -E '(PASS|FAIL) \[' | grep -E '<PATTERN>'
```

"Green" means `exit=0` and every named test shows `PASS` twice (once per `TEST_DB`). Do not push again while a run is in progress: the workflow cancels in-progress runs. Red steps expect a compile error naming the missing item. `#[cfg(test)]` code does not affect the release build, so `Docker: Server` still builds.

## Review Focus

1. **Live invite documents use mixed encodings.** The two live `registration_invites` documents (checked on the Pi copy) store `created_at`, `max_uses` and `times_used` as BSON `long` (timestamps as epoch milliseconds, 13 digits), `claims[].claimed_at` as an ISO **string**, `revoked` as `bool`, and have no `expires_at`. Both have `max_uses = times_used = 1`. Reading them must work. Expiry must compare against Int64 milliseconds: a string comparison would silently never match. New writes must produce the same types. (Task 1: `live_shape_documents_still_work`, `stored_shape_matches_live`, `reserve_rejects_expired`)
2. **Existing email plus a valid invite.** Upstream's `Account::new` returns the existing account and sends a reset email. That must not use up an invite. (Task 2: `existing_email_does_not_consume_invite`)
3. **A sign-up that fails after validation must not leak a use.** Reserve only after captcha, shield, email and password checks pass. Release if `Account::new` fails. (Task 2: `invalid_password_does_not_consume_invite`)
4. **A pasted code with surrounding whitespace** should work, and an empty code counts as missing. (Task 2: `invite_code_is_trimmed`, `fail_empty_invite_is_missing`)
5. **Flipping `invite_only` on the test stack must take effect.** Compose does not recreate a container when a bind-mounted file changes. `deploy.sh` restarts the services that read `Revolt.toml`, and the check reads `features.invite_only` back. (Task 7, Task 9)

---

## File structure

| Path (under `server/` unless rooted) | Responsibility |
|---|---|
| `crates/core/database/src/models/registration_invites/{mod.rs,model.rs,ops.rs,ops/mongodb.rs,ops/reference.rs}` | dablo's invite model, shared creation logic, atomic reservation |
| `crates/delta/src/routes/account/create_account/registration_invite_tests.rs` | Sign-up invite tests (child module of `create_account.rs`) |
| `crates/delta/src/routes/admin/{mod.rs,types.rs,invite_create.rs,invite_list.rs,invite_revoke.rs,tests.rs}` | `/admin/invites` |
| `crates/delta/src/cli.rs` | Admin CLI: argument parsing, the six commands |
| `crates/delta/src/routes/users/lookup_user.rs` | `GET /users/lookup` |
| `crates/services/autumn/src/redirect.rs` | Absolute redirect URL builder |
| `tests/config/revolt-toml.bats` (root) | Guards `config/Revolt.toml` |
| `teststack/invites-prepare.sh`, `teststack/e2e/specs/invites.spec.ts` (root) | Invite scenarios on the Pi |

Modified outside `server/`: `config/Revolt.toml`, `teststack/Revolt.toml.tmpl`, `teststack/deploy.sh`, `teststack/README.md`, `teststack/e2e/lib/session.ts`, `tests/teststack/config.bats`, `docker/server.Dockerfile`.

---

### Task 1: Registration invite model with an atomic reservation

**Files:**
- Create: `server/crates/core/database/src/models/registration_invites/mod.rs`, `model.rs`, `ops.rs`, `ops/mongodb.rs`, `ops/reference.rs`
- Modify: `server/crates/core/database/src/models/mod.rs` (`mod`, `pub use`, `+ registration_invites::AbstractRegistrationInvites` in `AbstractDatabase`), `server/crates/core/database/src/drivers/reference.rs` (import + field `pub registration_invites: Arc<Mutex<HashMap<String, RegistrationInvite>>>`)
- Test: `#[cfg(test)] mod tests` in `model.rs`

**Interfaces:**
- Produces (port from `git show pre-refresh:server/crates/core/database/src/models/registration_invites/model.rs`, **byte-for-byte the same fields and serde attributes**; collection `registration_invites`):
  - `auto_derived!(pub struct RegistrationInvite { code /* _id */, created_by, created_at, expires_at, max_uses: Option<u32>, times_used: u32, claims: Vec<InviteClaim>, revoked: bool } pub struct InviteClaim { user_id: String, claimed_at: Timestamp })`
  - `pub const INVITE_CODE_ALPHABET: [char; 55]`: the old `SAFE_ALPHABET`.
  - `pub enum InviteStatus { Active, Expired, Exhausted, Revoked }`, `impl Display` → `"Active"`, `"Expired"`, `"Fully Used"`, `"Revoked"`.
  - `impl RegistrationInvite`:
    - `pub async fn create(db: &Database, created_by: &str, code: Option<String>, max_uses: Option<u32>, expires_at: Option<Timestamp>) -> Result<RegistrationInvite>`. A custom code must match `^[a-zA-Z0-9_-]{3,64}$`, else `InvalidProperty`. A taken code gives `DuplicateNonce`. `max_uses == Some(0)` gives `InvalidProperty`. With no code, it generates `nanoid!(8, &INVITE_CODE_ALPHABET)`. Sets `times_used: 0`, `claims: []`, `revoked: false`.
    - `pub async fn reserve(db: &Database, code: &str) -> Result<InviteReservation>`: `reserve_registration_invite_use(code, Timestamp::now_utc())`.
    - `pub fn status(&self, now: Timestamp) -> InviteStatus`: precedence Revoked > Expired (`expires_at <= now`) > Exhausted (`times_used >= max_uses`) > Active.
  - `#[must_use] pub struct InviteReservation { pub code: String }` with `pub async fn claim(self, db: &Database, user_id: &str) -> Result<()>` (pushes `InviteClaim { user_id, claimed_at: now }`) and `pub async fn release(self, db: &Database) -> Result<()>`.
  - `#[async_trait] pub trait AbstractRegistrationInvites: Sync + Send` with:
    - `insert_registration_invite(&self, &RegistrationInvite) -> Result<()>`
    - `fetch_registration_invite(&self, code: &str) -> Result<RegistrationInvite>` (`NotFound`)
    - `fetch_all_registration_invites(&self) -> Result<Vec<RegistrationInvite>>`
    - `revoke_registration_invite(&self, code: &str) -> Result<()>` (`NotFound`; revoking twice is `Ok`)
    - `reserve_registration_invite_use(&self, code: &str, now: Timestamp) -> Result<()>` (`InvalidInvite` when unknown, revoked, expired or exhausted)
    - `release_registration_invite_use(&self, code: &str) -> Result<()>` (never below 0)
    - `push_registration_invite_claim(&self, code: &str, claim: &InviteClaim) -> Result<()>`

MongoDB algorithm: the reservation is the only gate, one `update_one`. Insert keeps the old `query!(self, insert_one, COL, &invite)`, which stores `Timestamp` and `u32` as Int64.

```rust
filter: doc! { "_id": code, "revoked": { "$ne": true }, "$and": [
  { "$or": [ { "max_uses": null }, { "$expr": { "$lt": ["$times_used", "$max_uses"] } } ] },
  { "$or": [ { "expires_at": null }, { "expires_at": { "$gt": Bson::Int64(now_epoch_millis) } } ] } ] }
update:  doc! { "$inc": { "times_used": 1_i64 } }          // matched_count == 0 → InvalidInvite
release: filter { "_id": code, "times_used": { "$gt": 0 } }, update { "$inc": { "times_used": -1_i64 } }
claim:   update { "$push": { "claims": to_bson(&claim) } } // to_bson writes claimed_at as an ISO string, like the live claims
```

Reference: the same rules, checked and applied under one `lock()` of `registration_invites`.

- [ ] **Step 1: Write the failing tests** (each in `database_test!(|db| async move { … })`)

```rust
async fn invite(db: &Database, code: &str, max: Option<u32>, exp: Option<Timestamp>) -> RegistrationInvite // helper: RegistrationInvite::create(db, "test", Some(code.into()), max, exp)
#[tokio::test] async fn reserve_is_atomic_under_concurrency() {
  // invite "race", max_uses Some(2); 10 × RegistrationInvite::reserve(&db, "race") via futures::future::join_all
  assert_eq!(oks, 2); assert!(errs.iter().all(|e| matches!(e.error_type, ErrorType::InvalidInvite)));
  assert_eq!(db.fetch_registration_invite("race").await.unwrap().times_used, 2);
}
#[tokio::test] async fn reserve_rejects_expired() {      // expires_at = now - 1 h → Err(InvalidInvite), times_used 0
}
#[tokio::test] async fn reserve_accepts_future_expiry_and_unlimited() { // now + 1 h and max_uses None: 3 reserves all Ok
}
#[tokio::test] async fn reserve_rejects_revoked_exhausted_unknown() {
  // revoke_registration_invite("rev") → reserve Err(InvalidInvite); max 1 after one reserve → Err(InvalidInvite); "nope" → Err(InvalidInvite)
}
#[tokio::test] async fn release_and_claim() {
  // reserve, release → times_used 0; release again → still 0; reserve, claim(&db, "U1") → times_used 1, claims[0].user_id == "U1"
}
#[tokio::test] async fn create_validates() {
  // Some("a b") → InvalidProperty; duplicate code → DuplicateNonce; max_uses Some(0) → InvalidProperty;
  // None → code.len() == 8 && all chars in INVITE_CODE_ALPHABET; created_by == "test", revoked == false
}
#[test] fn status_precedence() { // revoked+expired → Revoked; expired+exhausted → Expired; exhausted → Exhausted; else Active; Display "Fully Used"
}
#[tokio::test] async fn live_shape_documents_still_work() {
  // MongoDb only (return early on Database::Reference). Insert with mongo.col::<Document>("registration_invites") exactly:
  // { _id: "live", created_by: "CLI", created_at: Int64(1771369378210), max_uses: Int64(1), times_used: Int64(1),
  //   claims: [{ user_id: "01J…", claimed_at: "2026-02-17T23:10:00.000Z" }], revoked: false }
  let inv = db.fetch_registration_invite("live").await.unwrap();
  assert_eq!((inv.times_used, inv.max_uses, inv.claims.len()), (1, Some(1), 1));
  assert!(matches!(RegistrationInvite::reserve(&db, "live").await.unwrap_err().error_type, ErrorType::InvalidInvite));
}
#[tokio::test] async fn stored_shape_matches_live() {
  // MongoDb only: create (max 3, expires now+1h), reserve, claim; read the raw Document; assert element types:
  // created_at, expires_at, max_uses, times_used → ElementType::Int64; claims[0].claimed_at → ElementType::String; revoked → Boolean
}
```

- [ ] **Step 2: CI loop, red.** Expected: the `Server` job fails to compile tests with `cannot find … RegistrationInvite`.
- [ ] **Step 3: Implement** the five new files and the two upstream edits per Interfaces. Use `now_epoch_millis` from `Timestamp`'s Unix-epoch duration.
- [ ] **Step 4: CI loop, green**, pattern `registration_invites::model::tests`. Expected: 9 tests × 2 `PASS`.
- [ ] **Step 5: Commit** `feat(server): registration invite model with atomic reservation`.

---

### Task 2: Invite rules inside upstream's sign-up handler

**Decision (coexistence):** when `invite_only = true`, the handler validates only against dablo's `registration_invites`. Upstream's `fetch_account_invite`/`save_account_invite` are no longer called from sign-up; the `account_invites` model, ops and collection stay untouched. When `invite_only = false`, any `invite` field is ignored, as upstream does.

**Files:**
- Modify: `server/crates/delta/src/routes/account/create_account.rs`. Replace the "If required, fetch valid invite" block and the "Use up the invite" block. Delete upstream's test `success_valid_invite`, which asserts the replaced `account_invites` behaviour, and drop `AccountInvite` from that module's `use`. Keep `fail_invalid_invite`. Add `#[cfg(test)] mod registration_invite_tests;`.
- Create: `server/crates/delta/src/routes/account/create_account/registration_invite_tests.rs`

**Interfaces:**
- Consumes: `RegistrationInvite::{create, reserve}`, `InviteReservation::{claim, release}`, `db.fetch_registration_invite` (Task 1); `revolt_database::util::email::normalise_email`; `db.fetch_account_by_normalised_email`.
- Produces: `POST /auth/account/create` returns 400 `MissingInvite` or 400 `InvalidInvite` (upstream's typed errors) under `invite_only`.

Handler order after upstream's captcha, shield, email and password checks (unchanged):
1. If `invite_only`: `code = data.invite.as_deref().map(str::trim).filter(|c| !c.is_empty())`, else `MissingInvite`. Then `let reservation = Some(RegistrationInvite::reserve(db, code).await?)`.
2. `is_new = db.fetch_account_by_normalised_email(&normalise_email(email.clone())).await?.is_none()`.
3. `Account::new(db, email, password, true)`. On `Err`: release the reservation and return the original error.
4. If new: `reservation.claim(db, &account.id)`. Otherwise `release`.

Release and claim failures are logged with `log::error!` and never change the response: the reservation already enforces the limit. Live and test configs have no SMTP host, so invited accounts are verified at creation, which is what the web auto-login in plan 4 needs.

- [ ] **Step 1: Write the failing tests** (each starts with `overwrite_config(|c| c.api.registration.invite_only = true)` except the last; helper `signup(&harness, email, invite: Option<&str>) -> LocalResponse` posts `/auth/account/create` with password `"valid password"`)

```rust
#[rocket::async_test] async fn success_registration_invite_claimed() {
  // invite "good" (max None) → 204; inv.times_used == 1; inv.claims[0].user_id == account id (fetch_account_by_normalised_email)
}
#[rocket::async_test] async fn fail_missing_invite()          { /* no invite → 400, ErrorType::MissingInvite */ }
#[rocket::async_test] async fn fail_empty_invite_is_missing() { /* invite "  " → 400, MissingInvite */ }
#[rocket::async_test] async fn invite_code_is_trimmed()       { /* invite " good\n" → 204, times_used 1 */ }
#[rocket::async_test] async fn fail_expired_invite()   { /* expires now-1h → 400 InvalidInvite, times_used 0 */ }
#[rocket::async_test] async fn fail_revoked_invite()   { /* revoked → 400 InvalidInvite */ }
#[rocket::async_test] async fn fail_exhausted_invite() { /* max 1, one successful signup, second email → 400 InvalidInvite */ }
#[rocket::async_test] async fn concurrent_signups_one_use_invite() {
  // max 1; futures::join!(signup(a@…), signup(b@…)); statuses sorted == [NoContent, BadRequest]; the 400 is InvalidInvite;
  // inv.times_used == 1 && inv.claims.len() == 1
}
#[rocket::async_test] async fn existing_email_does_not_consume_invite() {
  // harness.new_user() → account email; signup(that email, "good") → 204; times_used == 0, claims empty
}
#[rocket::async_test] async fn invalid_password_does_not_consume_invite() { /* password "password" → CompromisedPassword; times_used 0 */ }
#[rocket::async_test] async fn account_invites_are_not_consulted() {
  // AccountInvite { id: "legacy", used: false, claimed_by: None }.save(&db); signup(.., "legacy") → 400 InvalidInvite
}
#[rocket::async_test] async fn invite_ignored_when_not_invite_only() {
  // invite_only false; revoked invite "rev" → 204; "rev" times_used still 0
}
```

- [ ] **Step 2: CI loop, red.** Expected: the tests compile, since they use only Task 1 items.
  - These fail: `success_registration_invite_claimed`, `invite_code_is_trimmed`, `concurrent_signups_one_use_invite`, `existing_email_does_not_consume_invite` (all 400 `InvalidInvite`), `fail_empty_invite_is_missing` (`InvalidInvite`, not `MissingInvite`) and `account_invites_are_not_consulted` (204).
  - The other rejection tests pass by accident: upstream rejects every code that is not in `account_invites`.
- [ ] **Step 3: Implement** the handler order above in `create_account.rs`. The diff touches only the two invite blocks, the imports and the test-module lines.
- [ ] **Step 4: CI loop, green**, pattern `create_account::`. Expected: the 12 new tests and upstream's remaining 8 `create_account` tests pass under both `TEST_DB`s.
- [ ] **Step 5: Commit** `feat(server): enforce registration invites in native sign-up`.

---

### Task 3: `/admin/invites` routes

**Files:**
- Create: `server/crates/delta/src/routes/admin/mod.rs` (`routes()` → `openapi_get_routes_spec![invite_create::create_registration_invite, invite_list::list_registration_invites, invite_revoke::revoke_registration_invite]`; `#[cfg(test)] mod tests;`), `types.rs`, `invite_create.rs`, `invite_list.rs`, `invite_revoke.rs`, `tests.rs`
- Modify: `server/crates/delta/src/routes/mod.rs`: `mod admin;` and `"/admin" => admin::routes(),` in **both** `mount_endpoints_and_merged_docs!` branches.

**Interfaces:**
- Consumes: Task 1 (`RegistrationInvite::create`, `fetch_all_registration_invites`, `revoke_registration_invite`).
- Produces, for plan 4's SDK (JSON identical to `pre-refresh`, see `git show pre-refresh:server/crates/delta/src/routes/admin/invite_create.rs`):
  - `types.rs`: `DataCreateRegistrationInvite { code: Option<String>, max_uses: Option<u32>, expires_at: Option<Timestamp> }`; `RegistrationInviteResponse { code, created_by, created_at, expires_at?, max_uses?, times_used, claims: Vec<InviteClaimResponse>, revoked }`; `InviteClaimResponse { user_id, claimed_at }`; `impl From<RegistrationInvite>`. Derive `Serialize, Deserialize, JsonSchema`; `skip_serializing_if = "Option::is_none"` on the optionals.
  - `POST /admin/invites` → 200 `RegistrationInviteResponse`, with `created_by = user.id`.
  - `GET /admin/invites` → 200 `Vec<RegistrationInviteResponse>`, newest `created_at` first.
  - `DELETE /admin/invites/<code>` → 204. It soft-revokes (`revoke_registration_invite`) and never deletes; an unknown code gives 404 `NotFound`.
  - Every route takes `user: User` and returns 403 `NotPrivileged` unless `user.privileged`. All use `#[openapi(tag = "Admin")]`.

- [ ] **Step 1: Write the failing tests** in `tests.rs` (helper: `admin(&harness)` = `new_user` + `db.update_user(&id, &PartialUser { privileged: Some(true), ..Default::default() }, vec![])`)

```rust
#[rocket::async_test] async fn non_privileged_user_is_forbidden() {
  // ordinary session: POST {} , GET, DELETE /admin/invites/x → each 403 + ErrorType::NotPrivileged; no invite was inserted
}
#[rocket::async_test] async fn unauthenticated_is_rejected() { /* GET without session → 401 */ }
#[rocket::async_test] async fn create_list_revoke() {
  // POST {"max_uses":2} → 200, body.code.len()==8, times_used 0, revoked false, created_by == admin id
  // GET → contains it; DELETE → 204; GET → same code with revoked == true (still listed: soft revoke)
  // RegistrationInvite::reserve(&db, code) → Err(InvalidInvite)
}
#[rocket::async_test] async fn create_custom_code_rules() {
  // {"code":"team-2027"} → 200; again → 409 DuplicateNonce; {"code":"no spaces"} → 400 InvalidProperty; {"max_uses":0} → 400 InvalidProperty
}
#[rocket::async_test] async fn revoke_unknown_code_is_404() { /* DELETE /admin/invites/missing → 404 NotFound */ }
```

- [ ] **Step 2: CI loop, red.** Expected: compile error, unresolved module `admin` items.
- [ ] **Step 3: Implement** the route files and the two mount lines.
- [ ] **Step 4: CI loop, green**, pattern `routes::admin::tests`. Expected: 5 × 2 `PASS`.
- [ ] **Step 5: Commit** `feat(server): /admin/invites routes for privileged users`.

---

### Task 4: Admin CLI in `revolt-delta`

**Files:**
- Create: `server/crates/delta/src/cli.rs` (with `#[cfg(test)] mod tests`)
- Modify: `server/crates/delta/src/main.rs`. Add `pub mod cli;`, and in the `#[launch]` function, after `revolt_config::configure!(api);`, add `if let Some(code) = cli::dispatch_from_env().await { std::process::exit(code) }`. Nothing else changes.

**Interfaces:**
- Consumes: Task 1 (`RegistrationInvite::create` with `created_by = "CLI"`, `status`, `fetch_all_registration_invites`, `revoke_registration_invite`); `db.fetch_user`, `db.update_user`.
- Produces: the command lines documented in `CLAUDE.md` "Admin CLI":
  - `admin user promote <user_id>`
  - `admin user demote <user_id>`
  - `admin user list-admins`
  - `admin invite create [--code CODE] [--max-uses N] [--expires ISO8601]` (short forms `-c`, `-m`, `-e` as in the old clap CLI)
  - `admin invite list`
  - `admin invite revoke <code>`
  - `pub enum AdminCommand { PromoteUser { user_id: String }, DemoteUser { user_id: String }, ListAdmins, CreateInvite { code: Option<String>, max_uses: Option<u32>, expires_at: Option<Timestamp> }, ListInvites, RevokeInvite { code: String } }` (`Debug, PartialEq`)
  - `pub fn parse_args<I: IntoIterator<Item = String>>(args: I) -> Result<Option<AdminCommand>, String>` (arguments after the program name). No arguments or `serve` gives `Ok(None)`. Anything malformed gives `Err` with `USAGE`. `--expires` is parsed with `Timestamp::parse`.
  - `pub async fn run(db: &Database, command: AdminCommand) -> revolt_result::Result<String>` returns the text to print:
    - `"Promoted user {id} to admin"` or `"User {id} is already an admin"`; the `Demoted …` and `… is not an admin` pair for demote.
    - A list-admins table with columns `ID  Username  Display Name`, or `"No admin users found"`.
    - `"Created invite code: {code}"`.
    - An invite table with columns `Code  Status  Uses (n/max or n/∞)  Created By  Expires`, where Status is `InviteStatus` Display, or `"No invite codes found"`.
    - `"Revoked invite code: {code}"`.
  - List-admins reads users with `privileged: true`: on `Database::MongoDb` through `col::<User>("users").find(doc!{"privileged": true})`, on `Database::Reference` by filtering its public `users` map. No upstream trait changes.
  - `pub async fn dispatch_from_env() -> Option<i32>`:
    - Parse error: print `USAGE` to stderr, `Some(2)`.
    - `Ok(None)`: `None`, so Rocket launches as before.
    - Otherwise connect with `DatabaseInfo::Auto` (no migrations), run, print to stdout and return `Some(0)`, or print the error to stderr and return `Some(1)`.

- [ ] **Step 1: Write the failing tests**

```rust
fn args(s: &str) -> Vec<String> { s.split_whitespace().map(String::from).collect() }
#[test] fn parse_no_args_or_serve_launches_server() { assert_eq!(parse_args(args("")), Ok(None)); assert_eq!(parse_args(args("serve")), Ok(None)); }
#[test] fn parse_all_six() {
  assert_eq!(parse_args(args("admin user promote U1")), Ok(Some(AdminCommand::PromoteUser { user_id: "U1".into() })));
  // demote U1, list-admins, invite list, invite revoke abc likewise
  assert_eq!(parse_args(args("admin invite create --code abc --max-uses 3 --expires 2027-01-01T00:00:00Z")),
    Ok(Some(AdminCommand::CreateInvite { code: Some("abc".into()), max_uses: Some(3), expires_at: Timestamp::parse("2027-01-01T00:00:00Z") })));
  assert_eq!(parse_args(args("admin invite create -c abc -m 3")), /* same with expires_at: None */);
  assert_eq!(parse_args(args("admin invite create")), Ok(Some(AdminCommand::CreateInvite { code: None, max_uses: None, expires_at: None })));
}
#[test] fn parse_rejects_bad_input() {
  for bad in ["admin", "admin user promote", "admin invite create --max-uses x", "admin invite create --expires tomorrow",
              "admin invite create --code", "admin invite nuke", "--help-me"] { assert!(parse_args(args(bad)).is_err(), "{bad}"); }
}
#[rocket::async_test] async fn promote_demote_list_admins() {
  // TestHarness user u: run(PromoteUser) → "Promoted user {u.id} to admin", fetch_user(u.id).privileged; again → "already an admin";
  // run(ListAdmins) contains u.id and u.username, and not a second unprivileged user's id; DemoteUser → privileged false
}
#[rocket::async_test] async fn invite_create_list_revoke() {
  // run(CreateInvite{code:Some("cli-1"),max_uses:Some(1),..}) == "Created invite code: cli-1"; created_by "CLI";
  // run(ListInvites) has a line with "cli-1", "Active", "0/1"; RevokeInvite → "Revoked invite code: cli-1"; ListInvites line shows "Revoked"
  // RevokeInvite{code:"missing"} → Err(NotFound)
}
```

- [ ] **Step 2: CI loop, red.** Expected: unresolved `cli`.
- [ ] **Step 3: Implement** `cli.rs` and the three `main.rs` lines.
- [ ] **Step 4: CI loop, green**, pattern `cli::tests`. Expected: 5 × 2 `PASS`, and `Docker: Server` green for the same SHA (`gh run list --workflow docker-server.yml --branch upstream-refresh --limit 1`).
- [ ] **Step 5: Commit** `feat(server): admin CLI for admins and registration invites`.

---

### Task 5: `GET /users/lookup` with its own rate-limit bucket

**Files:**
- Create: `server/crates/delta/src/routes/users/lookup_user.rs` (with tests)
- Modify: `server/crates/delta/src/routes/users/mod.rs` (`mod lookup_user;` and `lookup_user::lookup_user,` after `fetch_user_flags`), `server/crates/delta/src/util/ratelimits.rs` (in the `("users", _, _)` arm: `if let Some("lookup") = resource { return ("user_lookup", None); }`; limit `"user_lookup" => 10`)

**Interfaces:**
- Produces: `#[openapi(tag = "User Information")] #[get("/lookup?<username>&<discriminator>")] pub async fn lookup_user(db: &State<Database>, user: User, username: &str, discriminator: &str) -> Result<Json<v0::User>>`.
  - A bot caller (`user.bot.is_some()`) gets 400 `IsBot`.
  - Otherwise it calls `db.fetch_user_by_username` (case-insensitive; 404 `NotFound`) and `target.into(db, &user)`, then sets `online = false` and `status = None`.
  - Bucket `user_lookup` allows 10 per 10 s.

- [ ] **Step 1: Write the failing tests**

```rust
#[rocket::async_test] async fn lookup_finds_user_and_strips_presence() {
  // target with status text set via update_user; GET /users/lookup?username={UPPERCASED}&discriminator={d} as another user
  let u: v0::User = res.into_json().await.unwrap(); assert_eq!(u.id, target.id); assert!(!u.online); assert!(u.status.is_none());
}
#[rocket::async_test] async fn lookup_rejects_bots() { /* header x-bot-token: bot.token → 400, ErrorType::IsBot */ }
#[rocket::async_test] async fn lookup_unknown_user_is_404() { /* → 404 NotFound */ }
#[rocket::async_test] async fn lookup_uses_user_lookup_bucket() {
  assert_eq!(lookup_res.headers().get_one("X-RateLimit-Limit"), Some("10"));
  assert_eq!(fetch_self_res.headers().get_one("X-RateLimit-Limit"), Some("20")); // GET /users/@me stays in "users"
}
#[test] fn user_lookup_limit_is_10() { assert_eq!(DeltaRatelimits.resolve_bucket_limit("user_lookup"), 10); }
```

Under `TEST_DB` the ratelimiter never counts but still sets `X-RateLimit-Limit` from the resolved bucket. That makes the header a reliable bucket-selection check.

- [ ] **Step 2: CI loop, red.** Expected: unresolved `lookup_user`.
- [ ] **Step 3: Implement** the route and the five lines in the two upstream files.
- [ ] **Step 4: CI loop, green**, pattern `lookup_user::tests`. Expected: 5 × 2 `PASS`.
- [ ] **Step 5: Commit** `feat(server): user lookup by name and tag with a dedicated rate limit`.

---

### Task 6: Absolute autumn redirect URLs

**Files:**
- Create: `server/crates/services/autumn/src/redirect.rs` (with tests)
- Modify: `server/crates/services/autumn/src/main.rs` (`mod redirect;`), `server/crates/services/autumn/src/api.rs`. Three `Redirect::permanent` sites: in `fetch_preview` (`/{tag_str}/{file_id}/{filename}`) and in `fetch_file` and `fetch_file_mod` (`/{tag}/{file_id}/{safe_filename}`). Each becomes `Redirect::permanent(&original_file_url(&config.hosts.autumn, tag, &file_id, &file.filename))`.

**Interfaces:**
- Produces: `pub fn original_file_url(autumn_host: &str, tag: &str, file_id: &str, filename: &str) -> String`. It returns `"{host without trailing '/'}/{tag}/{file_id}/{encode_component(filename)}"`: the `safe_filename` encoding, now applied at all three sites. The preview site used the raw filename before, which is a malformed `Location` for names with spaces.

- [ ] **Step 1: Write the failing tests**

```rust
#[test] fn absolute_url_from_host() {
  assert_eq!(original_file_url("https://dablo.kildall.ar/autumn", "attachments", "01ABC", "photo.png"),
             "https://dablo.kildall.ar/autumn/attachments/01ABC/photo.png"); }
#[test] fn trailing_slash_host() { assert_eq!(original_file_url("https://x.test/autumn/", "icons", "1", "a.png"), "https://x.test/autumn/icons/1/a.png"); }
#[test] fn filename_is_percent_encoded() {
  assert_eq!(original_file_url("https://x.test", "attachments", "1", "my file#1.png"), "https://x.test/attachments/1/my%20file%231.png");
  assert!(original_file_url("https://x.test", "attachments", "1", "a/b?.png").ends_with("/1/a%2Fb%3F.png")); }
```

- [ ] **Step 2: CI loop, red.** Expected: unresolved `original_file_url`.
- [ ] **Step 3: Implement** `redirect.rs` and swap the three sites. Where a function has no `config` in scope, read it with `config().await`.
- [ ] **Step 4: CI loop, green**, pattern `redirect::tests`. Expected: 3 × 2 `PASS`. Then `grep -n 'Redirect::permanent(&format!("/' server/crates/services/autumn/src/api.rs` prints nothing.
- [ ] **Step 5: Commit** `fix(autumn): absolute redirect URLs for original files and previews`.

---

### Task 7: Config: `invite_only`, switchable test stack, leftovers

**Files:**
- Modify: `config/Revolt.toml` (`[api.registration] invite_only = true`; it has no `voso_legacy*` lines, so there is nothing else to remove there)
- Modify: `teststack/Revolt.toml.tmpl`: `invite_only = ${TEST_INVITE_ONLY}`, and delete `voso_legacy = ""` and `voso_legacy_ws = ""`.
- Modify: `teststack/deploy.sh`:
  - `TEST_INVITE_ONLY="${TEST_INVITE_ONLY:-false}"`, checked before rendering in both modes: anything but `true` or `false` exits 2 with `TEST_INVITE_ONLY must be true or false`.
  - Add `TEST_INVITE_ONLY` to the `envsubst` variable list. It is not a secret and is never written to the Pi `.env`.
  - After `docker compose up -d --build`, run `docker compose restart api events autumn january crond voice-ingress`, so a changed `Revolt.toml` takes effect.
- Modify: `teststack/README.md`: one line for `TEST_INVITE_ONLY=true ./deploy.sh`.
- Modify: `tests/teststack/config.bats`. Create: `tests/config/revolt-toml.bats`.
- Modify (upstream, separate commits): `server/Revolt.toml` and `server/crates/core/config/Revolt.toml`: delete the two leftover `voso_legacy*` lines. v0.16.5's `Hosts` struct no longer has these fields. In `server/Revolt.toml` also set `[hosts.livekit] worldwide = "ws://local.revolt.chat:7880"`; it pointed at gifbox's port 14706 (unlisted item S2, `carry`; LiveKit listens on 7880 per `server/livekit.example.yml`).
- Not carried: S1 (`server/.gitignore` exceptions). Both `crates/core/config/Revolt*.toml` files are already tracked, and ignore rules do not apply to tracked files.

- [ ] **Step 1: Write the failing tests**

`tests/teststack/config.bats` (reuses its `setup`, which renders with default env):

```bash
@test "invite_only defaults to false" {
  run "$PY" -c 'import sys,tomllib; assert tomllib.load(open(sys.argv[1],"rb"))["api"]["registration"]["invite_only"] is False' "$R/Revolt.toml"
  [ "$status" -eq 0 ]
}
@test "TEST_INVITE_ONLY=true renders invite_only = true" {
  TEST_INVITE_ONLY=true "$REPO/teststack/deploy.sh" --render-only "$R/t"
  run "$PY" -c 'import sys,tomllib; assert tomllib.load(open(sys.argv[1],"rb"))["api"]["registration"]["invite_only"] is True' "$R/t/Revolt.toml"
  [ "$status" -eq 0 ]
}
@test "TEST_INVITE_ONLY rejects anything but true or false" {
  TEST_INVITE_ONLY=yes run "$REPO/teststack/deploy.sh" --render-only "$R/y"
  [ "$status" -eq 2 ]
}
@test "no voso_legacy keys" { run grep -c voso "$R/Revolt.toml"; [ "$output" = "0" ]; }
```

`tests/config/revolt-toml.bats`: `config/Revolt.toml` parses with `tomllib`, `api.registration.invite_only` is `True`, and `grep -c voso config/Revolt.toml` prints `0`. Use the same `$PY` discovery as `config.bats`.

- [ ] **Step 2: Run** `bats -r tests`. Expected: "TEST_INVITE_ONLY=true renders…", "TEST_INVITE_ONLY rejects…", "no voso_legacy keys" and the `invite_only` check in `revolt-toml.bats` fail. "invite_only defaults to false" already passes (it guards the default), and every older test passes.
- [ ] **Step 3: Implement** the edits to `config/Revolt.toml`, the template, `deploy.sh` and the README.
- [ ] **Step 4: Run** `bats -r tests` (all pass) and `shellcheck teststack/deploy.sh` (clean).
- [ ] **Step 5: Commit** `fix(config): invite_only true to match the live instance` (`config/Revolt.toml`, `tests/config/`), then `feat(teststack): switchable invite_only` (the rest outside `server/`).
- [ ] **Step 6: Upstream leftovers.** Edit the two `server/` TOML files. Verify: `grep -rn voso server/ | grep -v CHANGELOG` prints nothing, and `grep -n 'worldwide = ' server/Revolt.toml` shows `:7880`. Run the CI loop (pattern `config`, green: `revolt-config` tests still pass). Commit `chore(server): drop leftover voso_legacy host keys` (both files' `voso` lines) and `fix(server): local-dev LiveKit URL uses LiveKit's port` (the `worldwide` line) as two commits.

---

### Task 8: Server image build items carried from plan 1

**Files:**
- Modify: `docker/server.Dockerfile`

- [ ] **Step 1: Find the cargo-chef version CI uses today.** Run `gh run view $(gh run list --workflow docker-server.yml --branch upstream-refresh --status success --limit 1 --json databaseId -q '.[0].databaseId') --log | grep -o 'Installed package `cargo-chef v[0-9.]*' | head -1`. Expected: one version `X.Y.Z`. If the line is missing (a cached layer), search older successful runs until one shows it.
- [ ] **Step 2: Edit:**
  - `RUN cargo install cargo-chef --locked --version X.Y.Z`.
  - In the `crond` stage add `COPY --from=debian /usr/bin/uname /usr/bin/uname`, as upstream's `server/crates/daemons/crond/Dockerfile` has.
  - Replace the comment above the `dav1d` stage with: `# libdav1d is linked dynamically (image "avif-native" via dav1d-sys). Upstream copies it into autumn and january; dablo's crond also links it through revolt-files, so it gets it too.`
- [ ] **Step 3: Verify the build.** Commit `build(server): uname in crond, pin cargo-chef, accurate dav1d comment` and push. Watch `Docker: Server` for that SHA: `gh run watch <id> --exit-status` exits 0, and its log contains `cargo-chef vX.Y.Z`.

---

### Task 9: Invite scenarios, CLI and redirects on the Pi test stack

**Files:**
- Create: `teststack/invites-prepare.sh`, `teststack/e2e/specs/invites.spec.ts`
- Modify: `teststack/e2e/lib/session.ts`, `teststack/README.md`

**Interfaces:**
- Consumes: `refresh` images containing Tasks 1–6 and 8; `deploy.sh` with `TEST_INVITE_ONLY` (Task 7).
- Produces:
  - `lib/session.ts`: `submitSignup(page: Page, input: { email: string; password: string; invite?: string }): Promise<{ status: number; type?: string }>`. It fills the `/login/create` form (field `invite` only when given), clicks "Create account", and returns the `/auth/account/create` response's status and JSON `type`.
  - `registerUser(page, name, opts: { invite?: string } = {})` uses it. Existing callers are unchanged.
  - `teststack/invites-prepare.sh` prints `export` lines for `E2E_INVITE_VALID` (`--max-uses 10`), `E2E_INVITE_ONCE` (`--max-uses 1`), `E2E_INVITE_EXPIRED` (`--expires 2020-01-01T00:00:00Z`) and `E2E_INVITE_REVOKED` (created, then revoked).
    - Codes are `e2e<epoch><suffix>`, created with `ssh dietpi@10.0.10.4 docker exec dablotest_api ./revolt-delta admin invite …`.
    - It exits non-zero if any CLI call fails.
    - `run.sh` already forwards `E2E_*` variables into the container.

- [ ] **Step 1: Write the spec** `specs/invites.spec.ts`. It uses `test.describe.configure({ mode: "serial" })`, and `beforeAll` skips unless `GET /api/` reports `features.invite_only === true` and all four `E2E_INVITE_*` are set.

```ts
test("registration with a valid invite succeeds", async ({ page }) => {
  const creds = await registerUser(page, "inv", { invite: process.env.E2E_INVITE_VALID });
  await expect(page.getByText(creds.username).first()).toBeVisible();
});
for (const [name, invite, type] of [["without an invite", undefined, "MissingInvite"],
    ["with an expired invite", process.env.E2E_INVITE_EXPIRED, "InvalidInvite"],
    ["with a revoked invite", process.env.E2E_INVITE_REVOKED, "InvalidInvite"]] as const) {
  test(`registration ${name} fails with ${type}`, async ({ page }) => {
    const r = await submitSignup(page, { email: uniqueEmail(), password: strongPassword(), invite });
    expect(r).toEqual({ status: 400, type });
    await expect(page.getByText("Choose a username", { exact: true })).toHaveCount(0);
  });
}
test("two simultaneous sign-ups on a one-use invite: exactly one succeeds", async ({ browser }) => {
  const [a, b] = [await newClientPage(browser), await newClientPage(browser)];
  const results = await Promise.all([a, b].map((p) => submitSignup(p, { email: uniqueEmail(), password: strongPassword(), invite: process.env.E2E_INVITE_ONCE })));
  expect(results.map((r) => r.status).sort()).toEqual([204, 400]);
  expect(results.find((r) => r.status === 400)?.type).toBe("InvalidInvite");
});
test("the used one-use invite is now exhausted", async ({ page }) => {
  expect(await submitSignup(page, { email: uniqueEmail(), password: strongPassword(), invite: process.env.E2E_INVITE_ONCE }))
    .toEqual({ status: 400, type: "InvalidInvite" });
});
```

`uniqueEmail(): string` and `strongPassword(): string` are extracted from `registerUser`'s inline generation and exported from `session.ts`. The spec asserts the API error type, not UI copy: the readable `InvalidInvite`/`MissingInvite` strings are plan 4.

- [ ] **Step 2: Confirm the images and deploy invite-only.** CI (`Upstream test suites`, `Docker: Server`) is green on the final SHA. Then `TEST_INVITE_ONLY=true teststack/deploy.sh`. From the Mac, `curl -sS --resolve dablo-test.kildall.ar:443:10.0.10.91 https://dablo-test.kildall.ar/api/ | jq -r '.revolt, .features.invite_only'` prints `0.16.5` and `true`. `ssh dietpi@10.0.10.4 'docker ps --filter name=dablotest_ --format "{{.Names}} {{.Status}}"'` shows every service up.
- [ ] **Step 3: Check that the CLI runs in the distroless image.** Run `ssh dietpi@10.0.10.4 "docker inspect -f '{{json .Config.Cmd}} {{.Config.WorkingDir}}' dablotest_api"`. Expected: `["./revolt-delta"]` and a working directory; `docker exec` runs there, and no shell is needed. Then run `ssh dietpi@10.0.10.4 docker exec dablotest_api ./revolt-delta admin invite list`. Expected: a table that includes the two live codes, each `Fully Used` and `1/1`, which proves the live-shape documents still read.
- [ ] **Step 4: Run the scenarios:** `eval "$(teststack/invites-prepare.sh)" && teststack/e2e/run.sh --project=chromium specs/invites.spec.ts`. Expected: 6 passing, 0 skipped. Then `teststack/e2e/run.sh --project=firefox specs/invites.spec.ts`. Expected: 6 passing.
- [ ] **Step 5: Look at the screenshots** in `teststack/e2e/test-results/` for the failure cases and the race. The sign-up form must still be showing with an error, not a blank or onboarding screen.
- [ ] **Step 6: Exercise the rest of the CLI** (all through `ssh dietpi@10.0.10.4 docker exec dablotest_api ./revolt-delta admin …`). Take the user id of a `registerUser` account from this run: `docker exec dablotest_database mongosh --quiet revolt --eval 'print(db.users.findOne({username:/^inv/})._id)'`.
  - `user promote <id>` prints `Promoted user <id> to admin`.
  - `user list-admins` lists `<id>`.
  - `user demote <id>` prints `Demoted …`, and `list-admins` no longer shows it.
  - `invite list` shows `$E2E_INVITE_ONCE` `Fully Used 1/1`, `$E2E_INVITE_EXPIRED` `Expired` and `$E2E_INVITE_REVOKED` `Revoked`.
  - `invite revoke nope` exits 1.
  - `admin bogus` exits 2.
- [ ] **Step 7: Check the claim in the database:** `docker exec dablotest_database mongosh --quiet revolt --eval "const i=db.registration_invites.findOne({_id:'$E2E_INVITE_ONCE'}); print(i.times_used, i.claims.length, typeof i.claims[0].claimed_at)"` prints `1 1 string`.
- [ ] **Step 8: Check the absolute autumn redirect.**
  - Pick an attached file in the copy: `ssh dietpi@10.0.10.4 "docker exec dablotest_database mongosh --quiet revolt --eval 'print(db.attachments.findOne({tag:\"attachments\",used_for:{\$exists:true},deleted:{\$ne:true}})._id)'"`.
  - From the Mac: `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' --resolve dablo-test.kildall.ar:443:10.0.10.91 https://dablo-test.kildall.ar/autumn/attachments/<id>/original`.
  - Expected: `301 https://dablo-test.kildall.ar/autumn/attachments/<id>/<encoded filename>`.
- [ ] **Step 9: Restore the shared default.** Run `teststack/deploy.sh` (invite_only false); the `curl` from Step 2 now prints `false`. Then `teststack/e2e/run.sh --project=chromium specs/smoke.spec.ts` passes, so plans 3 and 4 still register users without invites. (The lookup endpoint is exercised end-to-end by plan 4's Add Friend preview; here the Rust tests cover it.)
- [ ] **Step 10: Record** the results (test counts, the two live codes still listed as `Fully Used`, the redirect line) in `teststack/README.md`, then commit `test(teststack): invite scenarios, admin CLI and redirect checks`.

---

## Done when

- `Upstream test suites` is green on the final SHA, with every test named in Tasks 1–6 passing under `TEST_DB=REFERENCE` and `TEST_DB=MONGODB`. `Docker: Server` is green and has published `refresh` (never `latest`).
- `bats -r tests` passes locally.
- On the Pi with `invite_only = true`: a valid invite registers; no invite, an expired one, a revoked one and an exhausted one fail with the right typed error; two simultaneous sign-ups on a one-use invite give exactly one success; the six CLI commands behave as in Task 9; the redirect is absolute. The stack is then back on `invite_only = false`.
- `git log --oneline` shows one named commit per keeper inside `server/`. Only the upstream files listed in Global Constraints are touched: check with `git diff --stat <plan-2 start>..HEAD -- server/`.
