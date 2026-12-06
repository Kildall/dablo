#!/usr/bin/env bats
# Tests for scripts/ops/verify-backup.sh. ssh (the Pi) is stubbed on PATH; every
# call is logged so a test can assert that nothing was started there.

setup() {
  STUBS="$BATS_TEST_TMPDIR/stubs"
  mkdir -p "$STUBS"
  export SSH_LOG="$BATS_TEST_TMPDIR/ssh.log"
  cat > "$STUBS/ssh" <<'STUB'
#!/bin/sh
echo "$*" >> "$SSH_LOG"
case "$*" in
  *mongorestore*) cat >/dev/null ;;
  *countDocuments*)
    if [ -n "$STUB_RESTORED" ]; then echo "$STUB_RESTORED"
    else echo '{"migration_revision":50,"collections":{"accounts":3,"users":2}}'; fi ;;
  *ping*) echo 1 ;;
esac
exit 0
STUB
  chmod +x "$STUBS/ssh"
  export PATH="$STUBS:$PATH"

  DIR="$BATS_TEST_TMPDIR/backup"
  mkdir -p "$DIR"
  printf 'STUBDUMP' | gzip -c > "$DIR/mongo.archive.gz"
  echo '{"migration_revision":50,"collections":{"accounts":3,"users":2}}' > "$DIR/counts.json"
}

@test "passes when every restored count holds" {
  run scripts/ops/verify-backup.sh "$DIR"
  [ "$status" -eq 0 ]
  [[ "$output" == *"verify-backup: OK"* ]]
}
@test "fails when a restored count is short" {
  STUB_RESTORED='{"migration_revision":50,"collections":{"accounts":3,"users":1}}' run scripts/ops/verify-backup.sh "$DIR"
  [ "$status" -ne 0 ]
  [[ "$output" == *"FAIL users"* ]]
}
@test "fails before touching the Pi when counts.json has an empty collections object" {
  echo '{"migration_revision":50,"collections":{}}' > "$DIR/counts.json"
  run scripts/ops/verify-backup.sh "$DIR"
  [ "$status" -ne 0 ]
  [[ "$output" == *"lists no collections"* ]]
  [ ! -e "$SSH_LOG" ]
}
@test "fails when counts.json has no collections key" {
  echo '{"migration_revision":50}' > "$DIR/counts.json"
  run scripts/ops/verify-backup.sh "$DIR"
  [ "$status" -ne 0 ]
  [[ "$output" == *"lists no collections"* ]]
  [ ! -e "$SSH_LOG" ]
}
@test "fails when counts.json is not JSON" {
  echo 'not json' > "$DIR/counts.json"
  run scripts/ops/verify-backup.sh "$DIR"
  [ "$status" -ne 0 ]
  [ ! -e "$SSH_LOG" ]
}
@test "fails before touching the Pi when the archive is not valid gzip" {
  printf 'STUBDUMP' | gzip -c | head -c 12 > "$DIR/mongo.archive.gz"
  run scripts/ops/verify-backup.sh "$DIR"
  [ "$status" -ne 0 ]
  [[ "$output" == *"not valid gzip"* ]]
  [ ! -e "$SSH_LOG" ]
}
