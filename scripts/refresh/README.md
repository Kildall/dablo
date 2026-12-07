# Upstream refresh scripts

`pins.env` pins the upstream versions; `import-upstream.sh` replaces server/,
web/, desktop/ and livekit/ with squashed subtrees of those pins.

## Subtree-pull caveat

Upstream web and desktop use git submodules, which dablo removed after import
(gitlinks do not survive in dablo's tree). A future `git subtree pull` on web
or desktop reports a modify/delete conflict on the gitlink paths
(`web/packages/client/assets`, `web/packages/solid-livekit-components`,
`desktop/assets`) whenever upstream bumps a submodule. Resolve by keeping them
deleted, and bump `SLC_REF` in `pins.env` by hand (then re-pull
`web/packages/solid-livekit-components` from `up-slc`).

## Updating to a newer upstream version

`import-upstream.sh` is one-shot; later updates use the remotes it relied on.
Never use `git subtree pull <remote> <tag>`: it can auto-follow upstream tags
into `refs/tags`. Fetch into private refs and merge by commit instead.

```bash
. scripts/refresh/pins.env
git remote add up-server  "$SERVER_URL"
git remote add up-web     "$WEB_URL"
git remote add up-desktop "$DESKTOP_URL"
git remote add up-livekit "$LIVEKIT_URL"
git remote add up-slc     "$SLC_URL"
for r in server web desktop livekit slc; do
  git config remote.up-$r.tagOpt --no-tags
done

# fetch tags into refs/upstream/<name>/*, never into refs/tags
git fetch --no-tags up-server '+refs/tags/*:refs/upstream/server/*' '+refs/heads/*:refs/remotes/up-server/*'
# (same for up-web -> web, up-desktop -> desktop, up-livekit -> livekit, up-slc -> slc)

git subtree merge --squash --prefix=server refs/upstream/server/<tag>^{commit}
```

Prefixes: `server`, `web`, `desktop`, `livekit`, `web/packages/solid-livekit-components`.
Then update the matching `*_REF` in `pins.env` and the tree tests.

## After importing upstream

Run these after every import or subtree merge, before pushing:

1. `scripts/dev/pi-brand.sh check`. It applies every brand rule to a scratch copy of `web/`. A pass prints `checked N rule(s)`. A failure names the rule; fix it as described in `brand/README.md`.
2. `bats tests/brand`. If `dockerfile-drift.bats` fails, upstream changed `web/Dockerfile`: make the same change in `docker/web.Dockerfile` (keep the `web/` prefixes and the two brand layer steps).
3. Check the four server email templates (`server/crates/core/database/templates/*.whitelabel.txt`). If upstream changed them, take its text and remove the disclaimer sentence and developers link again. `bats tests/brand/emails.bats` and `tests/refresh/tree.bats` cover them.
4. Before rolling out the new web image, run the brand guard on the test stack (`teststack/README.md`, "Brand guard").

## web keepers allow-list

`web/` must equal upstream except for submodule plumbing and the dablo features
re-added as small named commits. `web-keepers.txt` lists, one exact path per line
relative to `web/` (no globs, `#` comments, sorted), every path such a commit
creates, edits or deletes. `tests/refresh/tree.bats` fails if `web/` differs from
`WEB_REF` anywhere not listed, if a listed path does not really differ, or if the
generated i18n catalogs are touched. Append the paths in the same commit that
changes them.

`web/packages/solid-livekit-components` is compared with `SLC_REF` instead, and
`slc-keepers.txt` is its allow-list (paths relative to that directory, same
rules): the hook leak fixes and the boost audio context of plan 3.

`web/packages/client/assets/` (dablo's brand assets, restored in plan 4 Task 14)
must be kept, not deleted, when a future subtree merge reports the assets
gitlink modify/delete conflict.

## Web toolchain on the Pi

The Mac has no Node toolchain. `scripts/dev/pi-web.sh <install|unit|typecheck|lint|fmt|lock>`
rsyncs `web/` to the Pi and runs the task in a throwaway `node:24-alpine`
container (`--rm`, named `dablo-webdev-*`). `fmt <paths>` and `lock` copy their
results back. CI remains the gate.
