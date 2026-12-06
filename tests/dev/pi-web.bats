#!/usr/bin/env bats
# Tests for scripts/dev/pi-web.sh. ssh and rsync are stubbed on PATH and record
# their arguments to $BATS_TMPDIR/calls. The remote command is shell-quoted, so
# spaces inside it appear as backslash-space; patterns use '.*' for them.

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
  SCRIPT="$BATS_TEST_DIRNAME/../../scripts/dev/pi-web.sh"
}

@test "unknown subcommand fails" {
  run "$SCRIPT" frobnicate
  [ "$status" -ne 0 ]
}
@test "no subcommand fails" {
  run "$SCRIPT"
  [ "$status" -ne 0 ]
}
@test "fmt without paths fails" {
  run "$SCRIPT" fmt
  [ "$status" -ne 0 ]
}
@test "unknown subcommand does not touch the Pi" {
  run "$SCRIPT" frobnicate
  [ ! -s "$BATS_TMPDIR/calls" ]
}
@test "runs a pinned node image, never latest" {
  run "$SCRIPT" unit
  [ "$status" -eq 0 ]
  grep -q 'node:24-alpine' "$BATS_TMPDIR/calls"
  ! grep -q ':latest' "$BATS_TMPDIR/calls"
}
@test "container is removed on exit, named dablo-webdev-*" {
  run "$SCRIPT" typecheck
  grep -q 'docker run --rm --name dablo-webdev-' "$BATS_TMPDIR/calls"
}
@test "rsync excludes generated directories" {
  run "$SCRIPT" install
  grep -q -e '--exclude=node_modules' "$BATS_TMPDIR/calls"
  grep -q -e '--exclude=packages/client/styled-system' "$BATS_TMPDIR/calls"
}
@test "never touches the test stack directory" {
  run "$SCRIPT" lint
  [ "$status" -eq 0 ]
  ! grep -q '/opt/compose' "$BATS_TMPDIR/calls"
}
@test "unit passes extra args to vitest" {
  run "$SCRIPT" unit -t foo
  grep -q 'vitest.*run' "$BATS_TMPDIR/calls"
  grep -q -e '-t.*foo' "$BATS_TMPDIR/calls"
}
@test "fmt rsyncs back exactly the given paths" {
  run "$SCRIPT" fmt packages/client/a.ts
  [ "$status" -eq 0 ]
  grep -q 'prettier.*--write' "$BATS_TMPDIR/calls"
  grep -q '^rsync .*dietpi@10.0.10.4:/home/dietpi/dablo-webdev/web/packages/client/a.ts' "$BATS_TMPDIR/calls"
}
@test "lock syncs back only pnpm-lock.yaml" {
  run "$SCRIPT" lock
  grep -q 'lockfile-only' "$BATS_TMPDIR/calls"
  grep -q 'pnpm-lock.yaml' "$BATS_TMPDIR/calls"
}
