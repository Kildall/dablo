# Dablo brand layer

`web/` is pristine upstream. The brand layer is a build-time engine that edits a
COPY of `web/` inside the Docker build (`docker/web.Dockerfile`), so the repo's
`web/` tree never changes and upstream refreshes stay clean.

- `engine.mjs`: rule constructors `substitute`, `rename`, `writeFile`, and `applyRules(webRoot, rules, { check })`. Node built-ins only. A rule that does not match exactly what it expects throws a `RuleError` naming its id, so an upstream change fails the build loudly instead of silently skipping a rename.
- `apply.mjs`: `node brand/apply.mjs <webRoot> [--check]`. Exit 1 and a message on the first failed rule. `--check` validates every rule in memory and writes nothing.
- `rules/index.mjs`: the ordered rule list (default export). Rules apply in order; a later rule sees earlier output: `name.mjs`, `wording.mjs`, then `look.mjs`.
- `rules/look.mjs`: the spec's look (corners, option selectors, icons, defaults). It copies `postcss-radius.cjs` (the corner table for literal radii in the generated CSS, registered after Panda in the copy's `postcss.config.cjs` and required relatively, so it works in any copy) and `look/moveProfile.ts` (the one-time move of stored themes, called from the theme store's `clean()` at hydration) into the client unchanged, so the tested code is the shipped code.
- `test/`: `node --test` suites.
- `mark/`: the mark and the "Dablo" lettering, and `build-icons.sh`, which regenerates the web brand files in `web/packages/client/assets/web/` from them (`mark/README.md`). Not a rule: nothing in it runs at build time.

`docker/web.Dockerfile` equals `web/Dockerfile` except for `web/` path prefixes (its build context is the repo root) and the two layer steps; `tests/brand/dockerfile-drift.bats` enforces that. `docker/web.Dockerfile.dockerignore` is the per-Dockerfile ignore file for that context.

There is no Node on the dev Mac: run `scripts/dev/pi-brand.sh test` (unit tests, plus the suites that apply every rule to the real `web/`) or `scripts/dev/pi-brand.sh check` (apply the rules to a scratch copy of `web/` with `--check`). `typecheck`, `lint` and `unit` apply the rules to a scratch copy and run upstream CI's `tsc --noEmit`, eslint and prettier, or vitest on it (`brand/dev/client-check.sh`); a rule that removes UI must leave them passing.
