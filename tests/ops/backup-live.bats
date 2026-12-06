#!/usr/bin/env bats
# Tests for scripts/ops/backup-live.sh. colima, mount and df are stubbed on PATH.

setup() {
  STUBS="$BATS_TEST_TMPDIR/stubs"
  mkdir -p "$STUBS"
  export BATS_TMPDIR="$BATS_TEST_TMPDIR"

  cat > "$STUBS/mount" <<'STUB'
#!/bin/sh
[ "$STUB_MOUNTED" = no ] && { echo "/dev/disk1s1 on / (apfs)"; exit 0; }
echo "/dev/disk9 on $BATS_TMPDIR/Volumes/Tarismo (hfs, local)"
echo "/dev/disk1s1 on / (apfs)"
STUB

  cat > "$STUBS/df" <<'STUB'
#!/bin/sh
echo "Filesystem 1024-blocks Used Available Capacity Mounted on"
echo "/dev/x 2000000000 1000 ${STUB_FREE_KB:-1000000000} 1% /"
STUB

  cat > "$STUBS/colima" <<'STUB'
#!/bin/sh
args="$*"
case "$args" in
  *mongodump*)
    [ -n "$STUB_DUMP_FAIL" ] && { echo "dump failed" >&2; exit 1; }
    [ -n "$STUB_DUMP_EMPTY" ] && exit 0
    printf 'STUBDUMP' | gzip -c ;;
  *mongosh*)
    echo '{"migration_revision":50,"collections":{"accounts":3,"registration_invites":2}}' ;;
  *"docker inspect"*)
    printf 'revolt_api\tghcr.io/kildall/dablo-api:latest\tsha256:aaa\n' ;;
  *tar*)
    printf 'STUBSECRET-not-printed' | gzip -c ;;
  *) echo "unexpected colima call: $args" >&2; exit 99 ;;
esac
STUB
  chmod +x "$STUBS"/*
  export PATH="$STUBS:$PATH"
}

@test "refuses when the destination volume is not a mount point" {
  STUB_MOUNTED=no run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/Volumes/Tarismo/x"
  [ "$status" -ne 0 ]
  [[ "$output" == *"not mounted"* ]]
}
@test "refuses when free space is under 5 GiB" {
  STUB_FREE_KB=1000000 run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
  [[ "$output" == *"free space"* ]]
}
@test "fails and leaves no timestamp dir when mongodump fails" {
  STUB_DUMP_FAIL=1 run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
  [ -z "$(ls -A "$BATS_TMPDIR/ok" 2>/dev/null)" ]
}
@test "fails when the dump is empty" {
  STUB_DUMP_EMPTY=1 run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
}
@test "never prints secret values" {
  run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [[ "$output" != *"STUBSECRET"* ]]
}
@test "success writes all artifacts and prints the directory last" {
  run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -eq 0 ]
  dir="${lines[$((${#lines[@]} - 1))]}"
  [ -d "$dir" ]
  for f in mongo.archive.gz stacks-dablo.tar.gz compose-dablo.tar.gz image-digests.txt counts.json; do
    [ -s "$dir/$f" ]
  done
  [ "$(jq .migration_revision "$dir/counts.json")" = 50 ]
  [ "$(stat -f %Lp "$dir/mongo.archive.gz")" = 600 ]
}
