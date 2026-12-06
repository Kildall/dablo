#!/usr/bin/env bash
# Run web/ toolchain tasks (install, unit, typecheck, lint, fmt, lock) on the Pi,
# because the Mac has no Node toolchain. Usage:
#   scripts/dev/pi-web.sh <install|unit|typecheck|lint|fmt|lock> [args]
# web/ is rsynced to the Pi, then a throwaway node:24-alpine container (--rm,
# default bridge, no published ports) runs the task. Nothing is left running.
# shellcheck disable=SC2029  # expanding variables on the client side is intended
set -euo pipefail

PI=dietpi@10.0.10.4
REMOTE_ROOT=/home/dietpi/dablo-webdev
REMOTE_WEB=$REMOTE_ROOT/web
IMAGE=node:24-alpine
PNPM=11.3.0

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
WEB=$ROOT/web

usage() {
  echo "usage: $0 <install|unit|typecheck|lint|fmt|lock> [args]" >&2
  exit 2
}

[ $# -ge 1 ] || usage
cmd=$1
shift

# quote ARGS as one string safe to embed in a shell script
quote() {
  local out="" a
  for a in "$@"; do out+=$(printf '%q ' "$a"); done
  printf '%s' "$out"
}

INSTALL='pnpm install --frozen-lockfile'
# CI's `mise build:deps`: unit tests resolve the built solid-livekit-components
DEPS="$INSTALL && pnpm --filter solid-livekit-components build \
&& pnpm --filter client exec lingui compile --typescript"
case "$cmd" in
  install) task=$INSTALL ;;
  unit) task="$DEPS && pnpm --filter client exec vitest run $(quote "$@")" ;;
  typecheck)
    task="$INSTALL && pnpm --filter solid-livekit-components build \
&& pnpm --filter client exec lingui compile --typescript \
&& pnpm --filter client exec node scripts/copyAssets.mjs \
&& pnpm --filter client exec panda codegen \
&& pnpm --filter client exec tsc --noEmit"
    ;;
  lint)
    task="$INSTALL && pnpm exec eslint --ext .ts,.tsx packages/client \
&& pnpm exec prettier --check 'packages/client/**/*.{ts,tsx,json}'"
    ;;
  fmt)
    [ $# -ge 1 ] || { echo "fmt needs at least one path (relative to web/)" >&2; exit 2; }
    task="$INSTALL && pnpm exec prettier --write $(quote "$@")"
    ;;
  lock) task='pnpm install --lockfile-only --ignore-scripts' ;;
  *) usage ;;
esac

name=dablo-webdev-$$

ssh "$PI" "mkdir -p $REMOTE_WEB"
rsync -a --delete \
  --exclude=node_modules --exclude=dist \
  --exclude=packages/client/public/assets \
  --exclude=packages/client/styled-system \
  "$WEB/" "$PI:$REMOTE_WEB/"

# runs as root in the container; hand the tree back to dietpi afterwards
inner="set -e; corepack enable; corepack prepare pnpm@$PNPM --activate >/dev/null; \
trap 'chown -R 1000:1000 /w' EXIT; $task"

cleanup() { ssh "$PI" "docker rm -f $name >/dev/null 2>&1 || true"; }
trap cleanup EXIT

ssh "$PI" "$(quote docker run --rm --name "$name" \
  -v "$REMOTE_WEB:/w" -v dablo-webdev-store:/pnpm-store \
  -e npm_config_store_dir=/pnpm-store -e CI=true -w /w "$IMAGE" sh -c "$inner")"

case "$cmd" in
  fmt)
    for p in "$@"; do
      mkdir -p "$WEB/$(dirname "$p")"
      rsync -a "$PI:$REMOTE_WEB/$p" "$WEB/$(dirname "$p")/"
    done
    ;;
  lock) rsync -a "$PI:$REMOTE_WEB/pnpm-lock.yaml" "$WEB/" ;;
esac
