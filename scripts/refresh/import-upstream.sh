#!/usr/bin/env bash
# Replace server/ web/ desktop/ livekit/ with pinned upstream subtrees.
# Run from the repo root on a non-main branch with a clean tree.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
# shellcheck source=pins.env
source scripts/refresh/pins.env

branch=$(git branch --show-current)
if [ -z "$branch" ]; then
  echo "refusing to run on a detached HEAD" >&2
  exit 1
fi
if [ -n "$(git log --grep='^git-subtree-dir: server$' -1 --format=%h)" ]; then
  echo "refusing to run: the import already happened (this script is one-shot)" >&2
  exit 1
fi
if [ "$branch" = "main" ]; then
  echo "refusing to run on main" >&2
  exit 1
fi
if [ -n "$(git status --porcelain)" ]; then
  echo "refusing to run with a dirty tree" >&2
  exit 1
fi

sub() { # prefix ref-or-sha
  git subtree add --squash --prefix="$1" "$(git rev-parse "$2^{commit}")" \
    -m "chore: import upstream $1 at $2"
}

git rev-parse -q --verify refs/tags/pre-refresh >/dev/null ||
  git tag -a pre-refresh main -m "dablo before the upstream refresh"

git rm -r -q server web desktop livekit
git commit -q -m "chore: remove vendored components ahead of subtree import

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"

sub server "$SERVER_REF"
sub web "$WEB_REF"
sub desktop "$DESKTOP_REF"
sub livekit "$LIVEKIT_REF"

git rm -q --cached web/packages/client/assets web/packages/solid-livekit-components desktop/assets
git rm -q web/.gitmodules desktop/.gitmodules
# git rm --cached leaves the empty submodule directories behind
rmdir web/packages/client/assets web/packages/solid-livekit-components desktop/assets
git commit -q -m "chore: drop upstream submodule links

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"

sub web/packages/solid-livekit-components "$SLC_REF"

git checkout pre-refresh -- desktop/assets
git commit -q -m "chore(desktop): restore dablo desktop assets

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
