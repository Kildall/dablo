#!/usr/bin/env bats
# teststack/e2e/run.sh against stubbed ssh/rsync: no network, no Pi.
# run.sh is copied into a scratch dir and run from there, so it never touches
# a developer's real teststack/e2e/test-results.

setup() {
  REPO="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  W="$BATS_TEST_TMPDIR"
  CALLS="$W/calls"
  : > "$CALLS"
  mkdir -p "$W/bin" "$W/e2e"
  cp "$REPO/teststack/e2e/run.sh" "$W/e2e/run.sh"
  export CALLS

  # ssh <host> <command>: log, then answer by command. Unknown commands (later
  # tasks add more ssh calls) succeed.
  cat > "$W/bin/ssh" <<'STUB'
#!/usr/bin/env bash
echo "ssh $*" >> "$CALLS"
case "$*" in
  *"npx playwright test"*) exit "${STUB_RUN_STATUS:-0}" ;;
  *":3001/net"*) exit "${STUB_PEER_STATUS:-0}" ;;
  *"test -d"*) [ -z "${STUB_NO_RESULTS:-}" ] ;;
  *) exit 0 ;;
esac
STUB
  # rsync <opts> <src> <dest>: log, and create the destination directory.
  cat > "$W/bin/rsync" <<'STUB'
#!/usr/bin/env bash
echo "rsync $*" >> "$CALLS"
for last; do :; done
case "$last" in *:*) ;; *) mkdir -p "$last" ;; esac
exit 0
STUB
  chmod +x "$W/bin/ssh" "$W/bin/rsync"
  export PATH="$W/bin:$PATH"
}

@test "remote results are cleared before the run" {
  run "$W/e2e/run.sh" --project=chromium
  [ "$status" -eq 0 ]
  rm_line=$(grep -n 'rm -rf .*test-results' "$CALLS" | head -n1 | cut -d: -f1)
  run_line=$(grep -n 'npx playwright test' "$CALLS" | head -n1 | cut -d: -f1)
  [ -n "$rm_line" ] && [ -n "$run_line" ] && [ "$rm_line" -lt "$run_line" ]
  grep -q 'rm -rf .*playwright-report' "$CALLS"
}

@test "results are copied back when the run produced them" {
  run "$W/e2e/run.sh" --project=chromium
  [ "$status" -eq 0 ]
  [ -d "$W/e2e/test-results" ]
  if grep -q "no results produced" <<< "$output"; then false; fi
}

@test "a failed install copies nothing back and says so" {
  STUB_RUN_STATUS=1 STUB_NO_RESULTS=1 run "$W/e2e/run.sh"
  [ "$status" -eq 1 ]
  grep -q "no results produced" <<< "$output"
  [ ! -d "$W/e2e/test-results" ]
  if grep -q "^rsync -a dietpi@" "$CALLS"; then false; fi
}

# line_of PATTERN: number of the first logged call matching PATTERN.
line_of() { grep -n -- "$1" "$CALLS" | head -n1 | cut -d: -f1; }

@test "the peer starts after syncing, answers before the run and is removed even if the run fails" {
  STUB_RUN_STATUS=1 run "$W/e2e/run.sh" --project=chromium
  [ "$status" -eq 1 ]
  sync=$(line_of '^rsync -a --delete'); up=$(line_of 'up -d --build e2e-peer')
  wait=$(line_of ':3001/net'); pw=$(line_of 'npx playwright test'); rm=$(line_of 'rm -sf e2e-peer')
  [ -n "$sync" ]
  [ -n "$up" ]
  [ -n "$wait" ]
  [ -n "$pw" ]
  [ -n "$rm" ]
  [ "$sync" -lt "$up" ]
  [ "$up" -lt "$wait" ]
  [ "$wait" -lt "$pw" ]
  [ "$pw" -lt "$rm" ]
}

@test "a peer that never answers stops the run and is removed" {
  STUB_PEER_STATUS=1 run "$W/e2e/run.sh" --project=chromium
  [ "$status" -eq 1 ]
  if grep -q 'npx playwright test' "$CALLS"; then false; fi
  grep -q 'rm -sf e2e-peer' "$CALLS"
}
