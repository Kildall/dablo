#!/usr/bin/env bash
# Print the dablo desktop version: MAJOR.MINOR.(PATCH*100+BUILD).
# Usage: version.sh [upstream_version] [build]
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck disable=SC1091
source "$root/scripts/desktop/release.env"

upstream="${1:-$(jq -r .version "$root/desktop/package.json")}"
build="${2:-$DABLO_DESKTOP_BUILD}"

if ! [[ "$build" =~ ^[0-9]+$ ]] || ((10#$build < 1 || 10#$build > 99)); then
  echo "version.sh: build must be an integer 1 to 99, got '$build'" >&2
  exit 1
fi
if ! [[ "$upstream" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "version.sh: upstream version must be N.N.N, got '$upstream'" >&2
  exit 1
fi
major="${BASH_REMATCH[1]}" minor="${BASH_REMATCH[2]}" patch="${BASH_REMATCH[3]}"
result="$major.$minor.$((10#$patch * 100 + 10#$build))"

if [ "$(printf '%s\n' "$DABLO_DESKTOP_FLOOR" "$result" | sort -V | tail -1)" != "$result" ] || [ "$result" = "$DABLO_DESKTOP_FLOOR" ]; then
  echo "version.sh: $result is not greater than the installed $DABLO_DESKTOP_FLOOR" >&2
  exit 1
fi
echo "$result"
