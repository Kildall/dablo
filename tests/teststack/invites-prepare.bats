#!/usr/bin/env bats
# teststack/invites-prepare.sh against a stub ssh (no network): what it asks the
# admin CLI for, what it prints for eval, and that a failed call prints nothing.

bats_require_minimum_version 1.5.0

setup() {
  REPO="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  SCRIPT="$REPO/teststack/invites-prepare.sh"
  STUB="$BATS_TEST_TMPDIR/bin"
  mkdir -p "$STUB"
  export SSH_LOG="$BATS_TEST_TMPDIR/ssh.log"
  # Fake ssh: log the arguments; fail when FAIL_ON matches them, like the CLI would.
  cat >"$STUB/ssh" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$SSH_LOG"
if [ -n "${FAIL_ON:-}" ] && [[ "$*" == *"$FAIL_ON"* ]]; then
  echo "Error: simulated" >&2
  exit 1
fi
echo "stub-cli-output"
EOF
  chmod +x "$STUB/ssh"
  export PATH="$STUB:$PATH"
}

@test "script is executable and parses" {
  [ -x "$SCRIPT" ]
  bash -n "$SCRIPT"
}

@test "prints exactly four export lines with valid custom codes" {
  run --separate-stderr "$SCRIPT"
  [ "$status" -eq 0 ]
  [ "${#lines[@]}" -eq 4 ]
  for name in VALID ONCE EXPIRED REVOKED; do
    [[ "$output" =~ export\ E2E_INVITE_${name}=e2e[0-9]+[a-z]+ ]]
  done
  while read -r _ assignment; do
    [[ "${assignment#*=}" =~ ^[a-zA-Z0-9_-]{3,64}$ ]]
  done <<<"$output"
  # CLI output stays off stdout
  [[ "$output" != *stub-cli-output* ]]
  [[ "$stderr" == *stub-cli-output* ]]
}

@test "asks the admin CLI in dablotest_api for the four invites and the revoke" {
  run --separate-stderr "$SCRIPT"
  [ "$status" -eq 0 ]
  eval "$output"
  run cat "$SSH_LOG"
  [ "${#lines[@]}" -eq 5 ]
  prefix="dietpi@10.0.10.4 docker exec dablotest_api ./revolt-delta admin invite"
  [ "${lines[0]}" = "$prefix create --code $E2E_INVITE_VALID --max-uses 10" ]
  [ "${lines[1]}" = "$prefix create --code $E2E_INVITE_ONCE --max-uses 1" ]
  [ "${lines[2]}" = "$prefix create --code $E2E_INVITE_EXPIRED --expires 2020-01-01T00:00:00Z" ]
  [ "${lines[3]}" = "$prefix create --code $E2E_INVITE_REVOKED" ]
  [ "${lines[4]}" = "$prefix revoke $E2E_INVITE_REVOKED" ]
}

@test "a failing CLI call exits non-zero and prints nothing to eval" {
  export FAIL_ON=revoke
  run --separate-stderr "$SCRIPT"
  [ "$status" -ne 0 ]
  [ -z "$output" ]
  [[ "$stderr" == *simulated* ]]
}
