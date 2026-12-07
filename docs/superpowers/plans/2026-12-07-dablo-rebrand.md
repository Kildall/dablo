# Dablo Rebrand Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dablo's web app, desktop app and emails show Dablo's name, mark and look, with no user-visible Stoat reference, applied as a build-time layer that leaves `web/` untouched.

**Architecture:** A Dablo-owned `brand/` directory holds a small Node engine and rule tables. Dablo's own `docker/web.Dockerfile` (a tracked copy of upstream's `web/Dockerfile`) copies `web/` into the build container, runs the engine over that copy (text rename, anchored source substitutions, a PostCSS radius rewrite), then builds as upstream does. Every rule must match exactly as declared or the build fails naming the rule. The desktop app and four email templates are edited directly (accepted exceptions).

**Tech Stack:** Node 24 ESM with `node --test` (no new dependencies in `brand/`), PostCSS (already in the web build), Vite/Panda/Lingui as upstream uses them, Electron Forge, Playwright harness in `teststack/e2e`, bats for repo tests.

**Spec:** `docs/superpowers/specs/2026-12-07-dablo-rebrand-design.md` (with `2026-12-07-dablo-rebrand-assets/`). Read it; it is the authority.

## Global Constraints

- No file under `web/` is edited, created or deleted, except the six brand files in `web/packages/client/assets/web/` (Dablo's own folder, Task 5). `git diff --stat main -- web ':!web/packages/client/assets'` stays empty for the whole branch. If one item truly cannot be reached from the layer, stop that item, record it in the task report with the reason; the controller decides.
- `server/`: only the four `server/crates/core/database/templates/*.whitelabel.txt` files change. `desktop/` and `.github/workflows/desktop*.yml` are edited directly.
- The name is "Dablo", capital D, in displayed text. Identifiers/paths use `dablo`.
- No user-visible "Stoat" and no user-visible link to a Stoat-run site (stoat.chat, revolt.wtf, revoltusercontent.com links shown to users, github.com/stoatchat, ko-fi.com/stoatchat, Bluesky). Licence and copyright notices in the source tree are not touched. Code identifiers are not renamed.
- Appearance settings keep working: Dablo changes defaults, never removes options.
- Corner table, selector rule, icon style, typeface, mark geometry: exact values in the spec sections "The look" and "The mark". Mark colour `#8a25ea`.
- The Mac mini has no Node. Anything needing Node runs on the Pi (`ssh dietpi@10.0.10.4`, throwaway `node:24-alpine` container, `--rm`, no published ports), via `scripts/dev/pi-brand.sh` from Task 1. `scp` to the Pi is broken: use rsync or ssh pipes.
- CI: never `gh run watch`. Poll `gh run view <id>` no more often than every 90 s. Push only the branch `dablo-rebrand`; never push or merge `main`.
- Never deploy to, restart or modify the live stack (`/opt/compose/dablo`, the Colima VM). The test stack (`teststack/deploy.sh`, `teststack/e2e/run.sh`, https://dablo-test.kildall.ar) is the only deployment target.
- No secrets in git or in output. Commit trailers on every commit:
  `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01EYk18HdLA8zWCEP2391xML`.
- Shell scripts pass `shellcheck`; follow the style of existing scripts in `scripts/` and tests in `tests/`.

## Review Focus

1. A rule whose target text occurs zero times or more than the declared count: the build must fail and name the rule (Task 1 tests).
2. A profile that already chose a non-Inter typeface or a custom avatar radius: untouched by the one-time move; and a profile that switches back to Inter/circle after the move stays switched back on the next load (Task 4 tests + Task 6 guard).
3. Small round things (status dots, slider thumbs, unread badges, radio buttons, the switch thumb) stay round after the corner rewrite (Task 4 unit cases + Task 6 guard shape checks).
4. Non-English catalogs: "Stoat" inside translations is renamed too; a catalog that never contains the word does not fail the build (Task 2 tests).
5. The wordmark and favicon stay legible in light mode and at 16 px (Task 5 render check).

---

### Task 1: The layer engine and build wiring

**Files:**
- Create: `brand/engine.mjs`, `brand/apply.mjs`, `brand/rules/index.mjs` (empty rule list), `brand/test/engine.test.mjs`, `brand/README.md`
- Create: `docker/web.Dockerfile`, `scripts/dev/pi-brand.sh`, `tests/brand/dockerfile-drift.bats`, `tests/dev/pi-brand.bats`
- Modify: `.github/workflows/docker-web.yml`, `.github/workflows/repo-tests.yml` (only if new bats dirs are not picked up automatically), `docker/README.md` if present

**Interfaces:**
- Produces (used by Tasks 2–5):
  - Rule shapes exported by `brand/engine.mjs`:
    - `substitute({ id, file, find, replace, count = 1 })`: exact string `find` must occur exactly `count` times in `file` (path relative to the web root); else throw `RuleError` whose message contains `id`.
    - `rename({ id, globs, pattern, replace, minFiles = 1 })`: regex replace over files matching `globs`; throws if fewer than `minFiles` files changed.
    - `writeFile({ id, file, from })`: copy a file from `brand/` into the web tree; throws if the destination's parent directory does not exist. `overwrite: true` required to replace an existing file.
    - `applyRules(webRoot, rules, { check = false }) -> { applied: string[] }`; `check: true` validates every rule without writing.
  - CLI: `node brand/apply.mjs <webRoot> [--check]`, exit 1 with one line per failed rule.
  - `brand/rules/index.mjs` default-exports the ordered rule array; later tasks add modules `brand/rules/{name,wording,look}.mjs` and append them there.
  - `scripts/dev/pi-brand.sh <test|check>`: rsync `brand/` and `web/` to the Pi; `test` runs `node --test brand/test/`, `check` runs `node brand/apply.mjs web/packages/client/.. --check` against a scratch copy. Exit status is the tool's.
  - `docker/web.Dockerfile`: build context is the repo root; it must equal `web/Dockerfile` except for path prefixes forced by the new context and the added layer steps: `COPY brand/ /brand/` and `RUN node /brand/apply.mjs /build` placed after the `COPY packages/` / `patches/` lines and before `pnpm install`.

- [ ] **Step 1:** Write `brand/test/engine.test.mjs`: `substitute` replaces once; throws naming the id on 0 matches and on 2 matches with `count: 1`; `count: 2` accepts exactly 2; `rename` throws when `minFiles` not reached; `check: true` leaves files byte-identical; rules apply in order (a later rule sees an earlier rule's output); `writeFile` refuses to overwrite without `overwrite: true`. Use `node:fs` temp dirs.
- [ ] **Step 2:** Run `scripts/dev/pi-brand.sh test` (write the script first, with `tests/dev/pi-brand.bats` covering usage errors in the style of `tests/dev/pi-web.bats`). Expected: tests fail, engine missing.
- [ ] **Step 3:** Implement `brand/engine.mjs` and `brand/apply.mjs`. No dependencies beyond Node built-ins (glob via `fs.globSync`).
- [ ] **Step 4:** `scripts/dev/pi-brand.sh test` passes; `scripts/dev/pi-brand.sh check` passes with the empty rule list.
- [ ] **Step 5:** Write `docker/web.Dockerfile`. Write `tests/brand/dockerfile-drift.bats`: it strips the documented differences from `docker/web.Dockerfile` and asserts the rest equals `web/Dockerfile`, so an upstream Dockerfile change fails the test until mirrored.
- [ ] **Step 6:** Point `.github/workflows/docker-web.yml` at `context: .`, `file: docker/web.Dockerfile`; add `brand/**`, `docker/web.Dockerfile` to `paths` and `dablo-rebrand` to `branches`. Keep tags logic unchanged.
- [ ] **Step 7:** Run the repo's bats suites touched (`bats tests/brand tests/dev tests/ci`) and `shellcheck` on new scripts. Commit.
- [ ] **Step 8:** Push `dablo-rebrand`, find the "Docker: Web" run, poll per the CI rule until it finishes, and confirm both architectures built. Record the image tag `sha-<sha>` in the report. If it fails, fix and repeat.

### Task 2: The name

**Files:**
- Create: `brand/rules/name.mjs`, `brand/test/name.test.mjs`
- Modify: `brand/rules/index.mjs`

**Interfaces:**
- Consumes: `rename`, `substitute` from Task 1.
- Produces: after the rules run, no displayed English string contains `Stoat`; `index.html` `<title>` and the PWA manifest `name`/`short_name` (in `vite.config.ts` of the build copy) are `Dablo`.

- [ ] **Step 1:** Tests in `brand/test/name.test.mjs` on fixture files: `Stoat` → `Dablo` inside `.po` `msgid`/`msgstr` lines and inside `.tsx` text; `createStoatWebVariables`, `stoat.js`, `stoatchat`, `https://stoat.chat/x` are byte-identical afterwards; a `.po` without the word does not throw; `.po` comment lines (`#:` origins) may change or not but the file stays parseable (msgid/msgstr pairing preserved, including multi-line entries).
- [ ] **Step 2:** `pi-brand.sh test` fails.
- [ ] **Step 3:** Implement the rules: word-boundary, case-sensitive `Stoat` in `packages/client/components/i18n/catalogs/*/messages.po` (all locales) and in `packages/client/{src,components}/**/*.{ts,tsx}`, excluding URL contexts and import specifiers; `substitute` rules for `index.html` title and manifest names. The Dockerfile already runs `lingui extract` + `compile` after the layer, so source and catalogs must stay in step.
- [ ] **Step 4:** `pi-brand.sh test` and `pi-brand.sh check` pass. Then on the Pi, in the scratch copy with rules applied, run `pnpm --filter client exec lingui extract` and confirm the English catalog has no `msgid` containing `Stoat` and reports no newly missing translations for a non-English locale compared with before (the rename must not orphan translations). Record the counts in the report.
- [ ] **Step 5:** Commit.

### Task 3: Wording and links

**Files:**
- Create: `brand/rules/wording.mjs`, `brand/test/wording.test.mjs`
- Modify: `brand/rules/index.mjs`

**Interfaces:**
- Consumes: `substitute` from Task 1; runs after Task 2's rules (anchors must be written against the text as Task 2 leaves it).
- Produces: every row of the spec's "Wording" table implemented as one or more named `substitute` rules (id prefix `wording/`).

- [ ] **Step 1:** List, from the real tree, every user-visible link to a Stoat-run site and every row of the spec's Wording table with its file and anchor. Put the list in the task report.
- [ ] **Step 2:** `brand/test/wording.test.mjs`: after applying all rules to a scratch copy of the real `web/` (the test takes the web root from `BRAND_WEB_ROOT`), a scan of `packages/client/{src,components}` finds no string literal or JSX text containing `stoat.chat`, `revolt.wtf`, `stoatchat`, `ko-fi.com`, `bsky.app` outside an allow-list that the test declares explicitly (API defaults, emoji CDN, code comments, non-displayed identifiers), each allow-list entry with a one-line reason.
- [ ] **Step 3:** Run it via `pi-brand.sh test`; it fails listing the remaining references.
- [ ] **Step 4:** Implement the rules until it passes. Removed UI must be removed cleanly (no empty containers, no dangling imports that fail typecheck or lint). Feedback, bug-tracker, source-code and login-footer GitHub links point at `https://github.com/Kildall/dablo` (issues: `/issues`).
- [ ] **Step 5:** On the Pi, in the scratch copy with rules applied, run the client typecheck. Expected: passes. Commit.

### Task 4: The look

**Files:**
- Create: `brand/rules/look.mjs`, `brand/postcss-radius.cjs`, `brand/test/radius.test.mjs`, `brand/test/look.test.mjs`
- Modify: `brand/rules/index.mjs`

**Interfaces:**
- Consumes: `substitute`, `writeFile` from Task 1.
- Produces:
  - `brand/postcss-radius.cjs`: a PostCSS plugin `dabloRadius()` rewriting every `border-radius` and per-corner radius declaration by the spec's table; exported pure function `mapRadius(value: string) -> string` for tests.
  - Rules (id prefix `look/`) that: register the plugin in the build copy's `postcss.config.cjs`; set the `--borderRadius-*` token values in `components/ui/themes/stoatWebTheme.ts`; make connected button groups follow the selector rule (`components/ui/components/design/Button.tsx`); default `interfaceFont` to `"IBM Plex Sans Variable"` and `avatarRadius` to `32`; change the avatar "rounded" preset from 15 to 32; make `Symbol` default to the rounded family with fill 1 (and the two places that add `material-symbols-outlined` by class name); add the one-time move of existing profiles.

- [ ] **Step 1:** `brand/test/radius.test.mjs` for `mapRadius`: `4px→3px`, `8px→6px`, `12px→8px`, `16px→10px`, `28px→12px`, `48px→16px`, `60px→16px`, `999px→10px`, `var(--borderRadius-full)` unchanged (the token itself is remapped), `50%`/`100%` unchanged by the plugin (handled per component, see Step 4), `0` unchanged, multi-value `16px 16px 16px 5px` mapped per value, `clamp(28px,3vw,48px)` → `16px`, `var(--max-radius)` unchanged, unknown functions unchanged.
- [ ] **Step 2:** `brand/test/look.test.mjs` for the one-time move, as a pure function `moveProfile(stored) -> stored` that the injected code calls: `{interfaceFont:"Inter", avatarRadius:50}` → Plex/32 and a marker set; marker already set → returned unchanged even if Inter/50; `interfaceFont:"Lexend"` kept; `avatarRadius:20` kept; missing theme object → unchanged.
- [ ] **Step 3:** `pi-brand.sh test` fails; implement until it passes.
- [ ] **Step 4:** Circles. Tokens: `full` → `10px`; `circle` stays a circle token. Then decide per use: avatars, server icons and round icon buttons become `32%`; elements under 22 px (status dots, thumbs, badges, radio) stay round. Implement with named `substitute` rules where a component's circle must become `32%`. List each decision in the report.
- [ ] **Step 5:** `pi-brand.sh check` passes; typecheck of the scratch copy passes; upstream's unit tests (`vitest run` in the scratch copy) still pass or fail only where a test asserts the old default (list those; they are expected and are not "fixed" by editing `web/`). Commit.

### Task 5: The mark and lettering (web)

**Files:**
- Create: `brand/mark/mark.svg`, `brand/mark/mark-mono.svg`, `brand/mark/wordmark.svg`, `brand/mark/build-icons.sh`, `brand/mark/README.md`
- Modify (generated outputs, committed): `web/packages/client/assets/web/{icon.ico,android-chrome-192x192.png,android-chrome-512x512.png,masking-512x512.png,monochrome.svg,wordmark.svg}`

**Note:** `web/packages/client/assets/` is Dablo's own brand folder (added by Dablo in commit `26eaaa9d9`, not an upstream path). Replacing these six files is the one permitted change under `web/`; the Global Constraint's `git diff` check excludes exactly this folder.

- [ ] **Step 1:** Refine `mark-sketch.svg` from the spec's assets folder into `brand/mark/mark.svg` (512 viewBox, tile `#8a25ea`, tile radius 23%, white d·b): even optical spacing, strokes that stay open at 16 px. `mark-mono.svg`: the d·b alone, `currentColor`, no tile. `wordmark.svg`: "Dablo" in IBM Plex Sans Bold converted to outlines, `currentColor`, same viewBox proportions the three call sites expect (compare with the file it replaces: `viewBox 0 0 510 301` is the Stoat one; check how `AuthPage.tsx`, `Home.tsx`, `Titlebar.tsx` size it and keep it fitting).
- [ ] **Step 2:** `brand/mark/build-icons.sh` regenerates every raster and the `.ico` from the SVGs (tools available on the Pi in a container, e.g. `rsvg-convert`, ImageMagick; document the image used). Maskable icon keeps the safe zone (mark within the centre 80%).
- [ ] **Step 3:** Render check: produce PNG previews at 16, 32, 64, 512 px on light and dark backgrounds plus the wordmark on `#1c1b22` and `#f3f1f8`, and look at them (Read the PNGs). Fix until the 16 px mark reads as "db" and the wordmark is legible on both. Save the previews to `docs/superpowers/specs/2026-12-07-dablo-rebrand-assets/final-mark/` for the owner.
- [ ] **Step 4:** Commit.

### Task 6: The guard, the proof build and the fix loop

**Files:**
- Create: `teststack/e2e/specs/brand.spec.ts`, `teststack/e2e/lib/brand.ts`
- Modify: `teststack/README.md`, rule files from Tasks 2–4 as fixes require

**Interfaces:**
- Consumes: the image built from the branch head; `teststack/deploy.sh --web-tag sha-<sha>`; helpers in `teststack/e2e/lib/{session,social}.ts`; the approved pictures and `preview-spike.spec.ts.txt` in the spec's assets folder (its scene set-up is the reference for the screenshots).
- Produces: `./run.sh --project=chromium specs/brand.spec.ts` green on the test stack; screenshots `brand-chat.png`, `brand-settings.png`, `brand-login.png` in `test-results/`.

- [ ] **Step 1:** Write `brand.spec.ts` per the spec's "The guard": no visible `Stoat` (case-insensitive, visible text and `title`/`aria-label`/`alt`/`placeholder`) and no `a[href]` to a Stoat-run host on login, sign-up, home, a server channel and every user-settings page; tab title `Dablo`; manifest `name` `Dablo`; favicon bytes equal the committed `icon.ico`; computed `border-radius` of: a filled button (10px), a chat avatar (32%), a status dot (round), the middle option of a 3-option selector (0 on all corners) and its first option (10px outer, 0 inner), also when that option is the selected one; computed `font-family` of body text starts with `IBM Plex Sans Variable` on a fresh profile; an icon's computed `font-family` is `Material Symbols Rounded` with `FILL 1`; a profile seeded with Inter/50 in storage loads as Plex/32, and after switching back to Inter in settings and reloading stays Inter. Save the three screenshots (dark mode, 1280×800, same scene as the spike).
- [ ] **Step 2:** Push the branch, wait for "Docker: Web" per the CI rule, deploy the image to the test stack with `teststack/deploy.sh --web-tag sha-<sha>` (other tags unchanged from what the stack runs now; read them from the Pi first), and confirm https://dablo-test.kildall.ar serves the new build.
- [ ] **Step 3:** Run the spec. Read the three screenshots and compare them with `approved-chat.png` and `approved-settings.png` by eye: corners, selector, icons, typeface. List every difference.
- [ ] **Step 4:** Fix failures and differences by changing rules in `brand/` (never `web/`), rebuild, redeploy, rerun. Repeat until the spec is green and the screenshots match the approved pictures apart from the name and mark. If an item cannot be reached from the layer after a real attempt, stop on that item and report it with the evidence.
- [ ] **Step 5:** Run the existing suite once against the rebranded build (`./run.sh --project=chromium`) and report failures; fix selectors in specs that depended on the word "Stoat" or on old shapes. Do not weaken unrelated assertions.
- [ ] **Step 6:** Copy the final three screenshots to `docs/superpowers/specs/2026-12-07-dablo-rebrand-assets/final/`. Document the guard in `teststack/README.md` (when to run it). Commit.

### Task 7: Desktop app

**Files:**
- Modify: `desktop/forge.config.ts`, `desktop/package.json`, `desktop/src/native/{deepLink,autoLaunch,tray,servers,discordRpc}.ts`, `desktop/src/main.ts`, `desktop/src/selector/index.html`, `desktop/chat.stoat.StoatDesktop.desktop` and `.metainfo.xml` (renamed to `ar.kildall.Dablo.*`), `desktop/assets/desktop/**` icons, `.github/workflows/desktop-build.yml`, `scripts/desktop/*`, `tests/ci/desktop-*.bats`
- Create: `brand/mark/build-desktop-icons.sh` (or extend `build-icons.sh`)

**Interfaces:**
- Consumes: `brand/mark/mark.svg`, `mark-mono.svg` from Task 5.
- Produces: product name `Dablo`; author `Kildall`; executable `dablo`; application id `ar.kildall.Dablo`; link scheme `dablo`; no `Stoat`/`Revolt Platforms` in anything the user sees (window titles, tray menu, installer, selector page, `.desktop`/metainfo); Discord presence off with its setting hidden; update feed unchanged.

- [ ] **Step 1:** Update the bats tests under `tests/ci/desktop-*.bats` first so they assert the new names and artifact paths; run them; they fail.
- [ ] **Step 2:** Make the changes. Discord presence: the feature is not started and the web setting that toggles it is hidden through a `brand/rules/wording.mjs` rule (the setting lives in the web client), not by editing `web/`.
- [ ] **Step 3:** Generate the desktop icon set from the mark (`.ico`, `.icns`, hicolor PNGs 16–512, tray icons in the formats the code loads); replace the Squirrel `iconUrl` (currently a stoat.chat URL) with a URL of the icon in the Dablo repo.
- [ ] **Step 4:** bats pass; desktop typecheck/lint/unit run on the Pi the way existing desktop tasks do (`scripts/desktop/`), and `scripts/desktop/pi-e2e.sh` if it applies to the changed paths. A scan of `desktop/` for user-visible `Stoat` (strings, HTML, config) returns only identifiers and licence text; list what remains and why.
- [ ] **Step 5:** Commit. Do not tag, draft or publish a release.

### Task 8: Emails and documentation

**Files:**
- Modify: `server/crates/core/database/templates/{verify,reset,deletion,suspension}.whitelabel.txt`
- Modify: `README.md`, `CLAUDE.md`, `docker/README.md`, `scripts/refresh/README.md`, `docs/superpowers/plans/2026-12-05-upstream-refresh-roadmap.md`
- Create: `tests/brand/emails.bats`

- [ ] **Step 1:** `tests/brand/emails.bats`: none of the four whitelabel templates contains `Stoat`, `Revolt` or `stoat.chat` (case-insensitive); each still contains its `{{url}}`-style placeholder(s) exactly as before. Run; fails.
- [ ] **Step 2:** Remove the disclaimer sentence and the developers link from the four files, leaving the rest byte-identical. Test passes. Check `scripts/refresh/` keeper lists and `tests/refresh/tree.bats`: if they assert `server/` is pristine apart from listed keepers, add these four files the way existing keepers are recorded.
- [ ] **Step 3:** Docs: how the brand layer works, how to add or fix a rule, what to do when a refresh makes a rule fail, how to run the guard, how to regenerate icons; the refresh README gains a "after importing upstream" step (run `pi-brand.sh check`, mirror `web/Dockerfile` changes, run the guard). Roadmap: a short "Dablo rebrand" section with what is left for the owner (rollout to live with the next server image for the emails, merge to main, desktop release with the fresh-install and re-login note).
- [ ] **Step 4:** Run all bats suites and shellcheck. Commit.
