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
    # Run the script the backup sends to the VM for real, against the docker stub.
    shift 2; exec "$@" ;;
  *tar*)
    case "$STUB_TAR_BAD" in
      gzip) printf 'not gzip at all' ;;
      truncated) head -c 40 "$BATS_TMPDIR/payload.tar.gz" ;;
      tar) printf 'gzip, but no tar inside' | gzip -c ;;
      *) cat "$BATS_TMPDIR/payload.tar.gz" ;;
    esac ;;
  *) echo "unexpected colima call: $args" >&2; exit 99 ;;
esac
STUB
  # The VM's docker: two live containers (one pulled, one loaded without a
  # registry digest) and one container that is not part of the stack.
  cat > "$STUBS/docker" <<'STUB'
#!/bin/sh
case "$1 $2" in
  "ps --format") printf 'revolt_api\nother_thing\nrevolt_web\n' ;;
  "inspect --format")
    case "$3" in
      *Config.Image*) echo "ghcr.io/kildall/dablo-${4#revolt_}:sha-abc" ;;
      *) echo "sha256:local${4#revolt_}" ;;
    esac ;;
  "image inspect")
    [ -n "$STUB_INSPECT_FAIL" ] && exit 1
    case "$5" in
      sha256:localapi) echo "ghcr.io/kildall/dablo-api@sha256:registryapi" ;;
      *) echo "" ;;
    esac ;;
  *) echo "unexpected docker call: $*" >&2; exit 99 ;;
esac
STUB

  mkdir -p "$BATS_TMPDIR/payload"
  echo 'STUBSECRET-not-printed' > "$BATS_TMPDIR/payload/.env"
  # Written to a file: bsdtar pads a stream to stdout, which gzip -t reports.
  tar -czf "$BATS_TMPDIR/payload.tar.gz" -C "$BATS_TMPDIR" payload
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
@test "fails and leaves no timestamp dir when a tarball is not gzip" {
  STUB_TAR_BAD=gzip run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
  [[ "$output" == *"not valid gzip"* ]]
  [ -z "$(ls -A "$BATS_TMPDIR/ok" 2>/dev/null)" ]
}
@test "fails when a tarball is truncated" {
  STUB_TAR_BAD=truncated run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
  [ -z "$(ls -A "$BATS_TMPDIR/ok" 2>/dev/null)" ]
}
@test "fails when a tarball is gzip without a tar archive inside" {
  STUB_TAR_BAD=tar run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
  [[ "$output" == *"not a readable tar archive"* ]]
  [[ "$output" != *"STUBSECRET"* ]]
}
@test "image-digests.txt records registry digests, and none for a loaded image" {
  run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -eq 0 ]
  [[ "$output" == *"no registry digest"* ]]
  dir="${lines[$((${#lines[@]} - 1))]}"
  [ "$(wc -l < "$dir/image-digests.txt" | tr -d ' ')" = 2 ]
  tab="$(printf '\t')"
  run cat "$dir/image-digests.txt"
  [ "${lines[0]}" = "revolt_api${tab}ghcr.io/kildall/dablo-api:sha-abc${tab}ghcr.io/kildall/dablo-api@sha256:registryapi${tab}sha256:localapi" ]
  [ "${lines[1]}" = "revolt_web${tab}ghcr.io/kildall/dablo-web:sha-abc${tab}none${tab}sha256:localweb" ]
}
@test "fails when the digest query fails" {
  STUB_INSPECT_FAIL=1 run scripts/ops/backup-live.sh --dest "$BATS_TMPDIR/ok"
  [ "$status" -ne 0 ]
  [ -z "$(ls -A "$BATS_TMPDIR/ok" 2>/dev/null)" ]
}
