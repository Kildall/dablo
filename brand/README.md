# Dablo brand layer

`web/` is pristine upstream. The brand layer is a build-time engine that edits a
COPY of `web/` inside the Docker build (`docker/web.Dockerfile`), so the repo's
`web/` tree never changes and upstream refreshes stay clean.

- `engine.mjs`: rule constructors `substitute`, `rename`, `writeFile`, and `applyRules(webRoot, rules, { check })`. Node built-ins only. A rule that does not match exactly what it expects throws a `RuleError` naming its id, so an upstream change fails the build loudly instead of silently skipping a rename.
- `apply.mjs`: `node brand/apply.mjs <webRoot> [--check]`. Exit 1 and a message on the first failed rule. `--check` validates every rule in memory and writes nothing.
- `rules/index.mjs`: the ordered rule list (default export). Rules apply in order; a later rule sees earlier output: `name.mjs`, `wording.mjs`, then `look.mjs`.
- `rules/look.mjs`: the spec's look (corners, option selectors, icons, defaults). It copies `postcss-radius.cjs` (the corner table for literal radii in the generated CSS, registered after Panda in the copy's `postcss.config.cjs` and required relatively, so it works in any copy) and `look/moveProfile.ts` (the one-time move of stored themes, called from the theme store's `clean()` at hydration) into the client unchanged, so the tested code is the shipped code.
- `look/login-art.svg`: the abstract art on the login page's left panel; `look.mjs` copies it into the client unchanged and mounts it in the hero, under the wordmark. Change the art in this file.
- Title bar: `look.mjs` copies `mark/mark.svg` unchanged next to the client's `Titlebar.tsx` (desktop app, and the browser while disconnected) and shows it there, 18px square, in place of the lettering.
- `test/`: `node --test` suites.
- `mark/`: the mark and the "Dablo" lettering, and `build-icons.sh`, which regenerates the web brand files in `web/packages/client/assets/web/` from them (`mark/README.md`). Not a rule: nothing in it runs at build time.

`docker/web.Dockerfile` equals `web/Dockerfile` except for `web/` path prefixes (its build context is the repo root) and the two layer steps; `tests/brand/dockerfile-drift.bats` enforces that. `docker/web.Dockerfile.dockerignore` is the per-Dockerfile ignore file for that context.

There is no Node on the dev Mac: run `scripts/dev/pi-brand.sh test` (unit tests, plus the suites that apply every rule to the real `web/`) or `scripts/dev/pi-brand.sh check` (apply the rules to a scratch copy of `web/` with `--check`). `typecheck`, `lint` and `unit` apply the rules to a scratch copy and run upstream CI's `tsc --noEmit`, eslint and prettier, or vitest on it (`brand/dev/client-check.sh`); a rule that removes UI must leave them passing.

## Add or fix a rule

A rule is one of three things from `engine.mjs`:

- `substitute({ id, file, find, replace, count })`: replace an exact string in one file. It fails unless `find` occurs exactly `count` times (default 1).
- `rename({ id, globs, pattern, replace, minFiles })`: the same over every file a glob matches.
- `writeFile({ id, file, from })`: copy a file from `brand/` into the web copy.

To add one:

1. Put it in the right file under `rules/`: `name.mjs` (the product name), `wording.mjs` (removed or reworded text), `look.mjs` (appearance). Give it an id like `wording/<what>`. The id is what an error message shows.
2. Match as much text as it takes to be unique, and no more. Never edit `web/`: only the rule list changes.
3. Add a test in `brand/test/` that applies the rules to the real `web/` and checks the result.
4. Run `scripts/dev/pi-brand.sh test`, then `scripts/dev/pi-brand.sh check`. A pass prints `checked N rule(s)` and no failures.
5. If the rule removes UI, also run `scripts/dev/pi-brand.sh typecheck` and `lint`. A removed component must take its now-unused imports with it, or eslint and prettier fail.

To fix a rule that fails, read the error. It names the rule id, the file and what it found instead of what it expected. Open that file in `web/`, find the text upstream changed, and change `find` (or `globs`, or `count`) to match. Rerun the steps above.

## When an upstream refresh makes a rule fail

The build fails on purpose: a rule that no longer matches would otherwise leave "Stoat" on screen.

1. Run `scripts/dev/pi-brand.sh check`. It stops at the first failing rule and names it. Later rules depend on earlier output, so fix them in the order they fail and rerun each time.
2. Fix each rule as above. If upstream moved or deleted the text on purpose, decide whether the rule is still needed. Delete it, and its test, only if the text is really gone.
3. If `tests/brand/dockerfile-drift.bats` fails, upstream changed `web/Dockerfile`. Make the same change in `docker/web.Dockerfile` (add the `web/` prefix to its COPY sources; keep the two brand layer steps).
4. Run the brand guard on the test stack (next section) with the new web image.

## The guard

`teststack/e2e/specs/brand.spec.ts` opens the built web image in a browser and fails on any visible "Stoat", any link to a Stoat-run site, a wrong tab title, icon or manifest name, and corners, fonts or icons off the spec. No CI job runs it. Run it after each upstream refresh and before each rollout of a web image. The steps are in the "Brand guard" section of `teststack/README.md`. A pass is every test green. It also saves screenshots to compare by eye.

The emails have their own check: `bats tests/brand/emails.bats` fails if a whitelabel email template names Stoat or Revolt.

## Regenerate the icons

The icons are files, not rules. After you change anything in `mark/`, run `brand/mark/build-icons.sh` (it runs on the Pi; see `mark/README.md`). It rewrites the six web brand files in `web/packages/client/assets/web/` and the desktop icons in `desktop/assets/desktop/`. Commit the results. Then update `ICON_SHA256` in `teststack/e2e/lib/brand.ts` to the new hash of `icon.ico`, or the guard fails on the favicon.
