#!/usr/bin/env bash
# Print "<status>\t<path>" for every path that differs between the upstream
# snapshot commit dablo's vendored copy came from and main:<dir>.
# Usage: delta-inventory.sh <server|web|desktop>
# Excludes lockfiles, CHANGELOG.md, compiled i18n catalogs (locales/) and .github/.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=pins.env
. "$here/pins.env"
case "${1:-}" in
  server) base="$SERVER_BASE" ;;
  web) base="$WEB_BASE" ;;
  desktop) base="$DESKTOP_BASE" ;;
  *) echo "usage: $0 <server|web|desktop>" >&2; exit 2 ;;
esac
dir="$1"
git diff --name-status --no-renames "$base" "main:$dir" -- . \
  ':(exclude,glob)**/pnpm-lock.yaml' ':(exclude,glob)**/package-lock.json' \
  ':(exclude,glob)**/yarn.lock' ':(exclude,glob)**/Cargo.lock' \
  ':(exclude,glob)**/CHANGELOG.md' ':(exclude,glob)**/locales/**' \
  ':(exclude,glob).github/**' ':(exclude,glob)**/.github/**' \
  | awk -F'\t' '{print $1"\t"$2}'
