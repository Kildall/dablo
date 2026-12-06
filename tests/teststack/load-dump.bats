#!/usr/bin/env bats
# Tests for teststack/load-dump.sh. ssh (the Pi) is stubbed on PATH and logs its calls.

setup() {
  REPO="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  STUBS="$BATS_TEST_TMPDIR/stubs"
  mkdir -p "$STUBS"
  export SSH_LOG="$BATS_TEST_TMPDIR/ssh.log"
  cat > "$STUBS/ssh" <<'STUB'
#!/bin/sh
echo "$*" >> "$SSH_LOG"
case "$*" in *mongorestore*) cat >/dev/null ;; esac
exit 0
STUB
  chmod +x "$STUBS/ssh"
  export PATH="$STUBS:$PATH"
  DIR="$BATS_TEST_TMPDIR/backup"
  mkdir -p "$DIR"
}

@test "a truncated archive is refused before anything is stopped or dropped" {
  printf 'STUBDUMP' | gzip -c | head -c 12 > "$DIR/mongo.archive.gz"
  run "$REPO/teststack/load-dump.sh" "$DIR"
  [ "$status" -ne 0 ]
  [[ "$output" == *"not valid gzip"* ]]
  [ ! -e "$SSH_LOG" ]
}
@test "a file that is not gzip is refused" {
  echo 'plain text' > "$DIR/mongo.archive.gz"
  run "$REPO/teststack/load-dump.sh" "$DIR"
  [ "$status" -ne 0 ]
  [ ! -e "$SSH_LOG" ]
}
@test "a valid archive is restored between stop and start" {
  printf 'STUBDUMP' | gzip -c > "$DIR/mongo.archive.gz"
  run "$REPO/teststack/load-dump.sh" "$DIR"
  [ "$status" -eq 0 ]
  run cat "$SSH_LOG"
  [[ "${lines[0]}" == *"docker compose stop"* ]]
  [[ "${lines[1]}" == *"dropDatabase"* ]]
  [[ "${lines[2]}" == *"mongorestore"* ]]
  [[ "${lines[3]}" == *"docker compose start"* ]]
}
