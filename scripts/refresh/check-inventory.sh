#!/usr/bin/env bash
# Verify every path printed by delta-inventory.sh (server, web, desktop) appears in
# docs/superpowers/specs/2026-12-05-unlisted-changes.md inside backticks.
# A backticked entry that ends in "/" counts as covering every path under that prefix.
# Prints the uncovered paths (empty output and exit 0 means complete).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
doc="$here/../../docs/superpowers/specs/2026-12-05-unlisted-changes.md"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# every backticked token in the document, sorted
grep -o '`[^`]*`' "$doc" | tr -d '`' | sort -u > "$tmp/tokens"
grep '/$' "$tmp/tokens" > "$tmp/prefixes" || true

for c in server web desktop; do
  "$here/delta-inventory.sh" "$c" | cut -f2
done | sort -u > "$tmp/paths"

# exact matches
comm -23 "$tmp/paths" "$tmp/tokens" > "$tmp/unmatched"

# remove those under a documented prefix
: > "$tmp/uncovered"
while IFS= read -r p; do
  covered=0
  while IFS= read -r pre; do
    case "$p" in "$pre"*) covered=1; break ;; esac
  done < "$tmp/prefixes"
  [ "$covered" -eq 1 ] || printf '%s\n' "$p" >> "$tmp/uncovered"
done < "$tmp/unmatched"

echo "paths in inventory: $(wc -l < "$tmp/paths" | tr -d ' ')" >&2
echo "uncovered: $(wc -l < "$tmp/uncovered" | tr -d ' ')" >&2
cat "$tmp/uncovered"
[ ! -s "$tmp/uncovered" ]
