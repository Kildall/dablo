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
