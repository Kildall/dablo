#!/usr/bin/env bash
# Print the image tags to publish for a git ref, one per line.
# Usage: image-tags.sh <git-ref> <sha>
# Only refs/heads/main may publish "latest".
set -euo pipefail

if [ "$#" -ne 2 ] || [ -z "$1" ] || [ -z "$2" ]; then
  echo "usage: $0 <git-ref> <sha>" >&2
  exit 2
fi

ref="$1"
sha="$2"

echo "sha-${sha}"
case "$ref" in
  refs/heads/main) echo "latest" ;;
  refs/heads/upstream-refresh) echo "refresh" ;;
esac
