#!/usr/bin/env bats
# Tests for scripts/dev/pi-brand.sh. ssh and rsync are stubbed on PATH and record
# their arguments to $BATS_TMPDIR/calls.

setup() {
  STUBS="$BATS_TEST_TMPDIR/stubs"
  mkdir -p "$STUBS"
  export BATS_TMPDIR="$BATS_TEST_TMPDIR"
  for t in ssh rsync; do
    cat > "$STUBS/$t" <<'STUB'
#!/bin/sh
echo "$(basename "$0") $*" >> "$BATS_TMPDIR/calls"
STUB
    chmod +x "$STUBS/$t"
  done
  : > "$BATS_TMPDIR/calls"
  export PATH="$STUBS:$PATH"
  SCRIPT="$BATS_TEST_DIRNAME/../../scripts/dev/pi-brand.sh"
}

@test "no subcommand fails" {
  run "$SCRIPT"
  [ "$status" -eq 2 ]
}
@test "unknown subcommand fails without touching the Pi" {
  run "$SCRIPT" frobnicate
  [ "$status" -eq 2 ]
  [ ! -s "$BATS_TMPDIR/calls" ]
}
@test "extra arguments fail" {
  run "$SCRIPT" test extra
  [ "$status" -eq 2 ]
}
@test "test runs node --test in a pinned throwaway container" {
  run "$SCRIPT" test
  [ "$status" -eq 0 ]
  grep -q 'docker run --rm --name dablo-branddev-' "$BATS_TMPDIR/calls"
  grep -q 'node:24-alpine' "$BATS_TMPDIR/calls"
  grep -q 'node.*--test.*brand/test/' "$BATS_TMPDIR/calls"
  ! grep -q ':latest' "$BATS_TMPDIR/calls"
}
@test "check runs apply.mjs --check on a scratch copy" {
  run "$SCRIPT" check
  [ "$status" -eq 0 ]
  grep -q 'brand/apply.mjs.*--check' "$BATS_TMPDIR/calls"
  grep -q 'webcopy' "$BATS_TMPDIR/calls"
}
@test "rsyncs brand/ and web/ from the repo root, not a worktree path" {
  run "$SCRIPT" test
  grep -q '^rsync .*/brand/ dietpi@10.0.10.4:/home/dietpi/dablo-branddev/brand/' "$BATS_TMPDIR/calls"
  grep -q '^rsync .*/web/ dietpi@10.0.10.4:/home/dietpi/dablo-branddev/web/' "$BATS_TMPDIR/calls"
  ! grep -q '/\.worktrees/' "$BATS_TMPDIR/calls"
}
@test "never touches live or test stack directories" {
  run "$SCRIPT" check
  ! grep -q '/opt/compose' "$BATS_TMPDIR/calls"
  ! grep -q '/opt/stacks' "$BATS_TMPDIR/calls"
}
@test "extract runs the lingui before/after comparison in the pinned container" {
  run "$SCRIPT" extract
  [ "$status" -eq 0 ]
  grep -q 'node:24-alpine' "$BATS_TMPDIR/calls"
  grep -q 'brand/dev/extract-check.sh' "$BATS_TMPDIR/calls"
}
@test "test points the real-tree suites at the synced web/" {
  run "$SCRIPT" test
  [ "$status" -eq 0 ]
  grep -q 'BRAND_WEB_ROOT=/w/web' "$BATS_TMPDIR/calls"
}
@test "typecheck applies the rules and runs tsc in the pinned container" {
  run "$SCRIPT" typecheck
  [ "$status" -eq 0 ]
  grep -q 'docker run --rm --name dablo-branddev-' "$BATS_TMPDIR/calls"
  grep -q 'node:24-alpine' "$BATS_TMPDIR/calls"
  grep -q 'brand/dev/client-check.sh.*typecheck' "$BATS_TMPDIR/calls"
  grep -q 'dablo-branddev-store:/pnpm-store' "$BATS_TMPDIR/calls"
  grep -q 'node /w/brand/apply.mjs /tmp/w$' "$BATS_TEST_DIRNAME/../../brand/dev/client-check.sh"
  grep -q 'exec tsc --noEmit' "$BATS_TEST_DIRNAME/../../brand/dev/client-check.sh"
}
@test "lint runs eslint and prettier on the branded copy" {
  run "$SCRIPT" lint
  [ "$status" -eq 0 ]
  grep -q 'brand/dev/client-check.sh.*lint' "$BATS_TMPDIR/calls"
  grep -q 'eslint --ext .ts,.tsx packages/client' "$BATS_TEST_DIRNAME/../../brand/dev/client-check.sh"
  grep -q 'prettier --check' "$BATS_TEST_DIRNAME/../../brand/dev/client-check.sh"
}
@test "check and test mount no pnpm store" {
  run "$SCRIPT" check
  ! grep -q 'pnpm-store' "$BATS_TMPDIR/calls"
}
@test "unit applies the rules and runs upstream's vitest on the branded copy" {
  run "$SCRIPT" unit
  [ "$status" -eq 0 ]
  grep -q 'node:24-alpine' "$BATS_TMPDIR/calls"
  grep -q 'brand/dev/client-check.sh.*unit' "$BATS_TMPDIR/calls"
  grep -q 'dablo-branddev-store:/pnpm-store' "$BATS_TMPDIR/calls"
  grep -q 'run test:unit' "$BATS_TEST_DIRNAME/../../brand/dev/client-check.sh"
}
