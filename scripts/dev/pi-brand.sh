#!/usr/bin/env bash
# Run the brand layer's Node tasks on the Pi, because the Mac has no Node.
#   scripts/dev/pi-brand.sh <test|check|extract>
# test:  node --test brand/test/*.test.mjs (Node 24 takes globs, not directories)
# check: node brand/apply.mjs <scratch copy of web/> --check
# extract: pnpm install on a scratch copy, run `lingui extract` before and after the
#          rules, and print the catalog counts (needs network; takes minutes)
# brand/ and web/ are rsynced to the Pi, then a throwaway node:24-alpine
# container (--rm, default bridge, no published ports) runs the task.
# shellcheck disable=SC2029  # expanding variables on the client side is intended
set -euo pipefail

PI=dietpi@10.0.10.4
REMOTE_ROOT=/home/dietpi/dablo-branddev
IMAGE=node:24-alpine

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)

usage() {
  echo "usage: $0 <test|check|extract>" >&2
  exit 2
}

[ $# -eq 1 ] || usage
cmd=$1

case "$cmd" in
  test) task='node --test brand/test/*.test.mjs' ;;
  check)
    # apply.mjs --check never writes, but work on a copy so a bug cannot touch the synced web/
    task='rm -rf /tmp/webcopy && cp -r web /tmp/webcopy && node brand/apply.mjs /tmp/webcopy --check'
    ;;
  extract) task='sh /w/brand/dev/extract-check.sh' ;;
  *) usage ;;
esac

quote() {
  local out="" a
  for a in "$@"; do out+=$(printf '%q ' "$a"); done
  printf '%s' "$out"
}

name=dablo-branddev-$$

ssh "$PI" "mkdir -p $REMOTE_ROOT/brand $REMOTE_ROOT/web"
rsync -a --delete "$ROOT/brand/" "$PI:$REMOTE_ROOT/brand/"
# web/ is only read; skip generated and heavy directories
rsync -a --delete \
  --exclude=node_modules --exclude=dist \
  --exclude=packages/client/public/assets \
  --exclude=packages/client/styled-system \
  "$ROOT/web/" "$PI:$REMOTE_ROOT/web/"

cleanup() { ssh "$PI" "docker rm -f $name >/dev/null 2>&1 || true"; }
trap cleanup EXIT

ssh "$PI" "$(quote docker run --rm --name "$name" \
  -v "$REMOTE_ROOT:/w:ro" -w /w "$IMAGE" sh -c "$task")"
