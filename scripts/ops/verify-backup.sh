#!/usr/bin/env bash
# Prove a backup-live.sh backup restores: load mongo.archive.gz into a scratch
# MongoDB on the Pi and check every collection count is >= counts.json.
# Usage: verify-backup.sh <backup-dir>
# Exit 0 only when the restore succeeds and all counts hold. The scratch
# container and network are removed on every exit path.
set -euo pipefail
umask 077

PI_HOST="${PI_HOST:-dietpi@10.0.10.4}"
IMAGE="${VERIFY_IMAGE:-mongo:8.2}"
NAME="dablo-backup-verify"
NET="dablo-backup-verify-net"

die() { echo "verify-backup: $*" >&2; exit 1; }

[ $# -eq 1 ] || { echo "usage: $0 <backup-dir>" >&2; exit 2; }
DIR="$1"
[ -s "$DIR/mongo.archive.gz" ] || die "missing $DIR/mongo.archive.gz"
[ -s "$DIR/counts.json" ] || die "missing $DIR/counts.json"
# With no collections listed, the count loop below would pass without checking anything.
jq -e '.migration_revision != null and (.collections | type == "object" and length > 0)' \
  "$DIR/counts.json" >/dev/null 2>&1 || die "$DIR/counts.json lists no collections"
gzip -t "$DIR/mongo.archive.gz" || die "$DIR/mongo.archive.gz is not valid gzip"

pi() { ssh -o BatchMode=yes "$PI_HOST" "$@"; }

cleanup() {
  pi "docker rm -fv $NAME >/dev/null 2>&1; docker network rm $NET >/dev/null 2>&1; true" || true
}
trap cleanup EXIT

# Start from a clean slate in case an earlier run was killed.
cleanup

echo "verify-backup: starting scratch $IMAGE on the Pi" >&2
pi "docker network create $NET >/dev/null && docker run -d --name $NAME --network $NET --memory 2g $IMAGE >/dev/null" \
  || die "could not start scratch mongo"

ready=0
for _ in $(seq 1 60); do
  if pi "docker exec $NAME mongosh --quiet --eval 'db.adminCommand({ping:1}).ok' 2>/dev/null" | grep -q '^1$'; then
    ready=1; break
  fi
  sleep 2
done
[ "$ready" = 1 ] || die "scratch mongo did not become ready"

echo "verify-backup: restoring archive" >&2
pi "docker exec -i $NAME mongorestore --archive --gzip --drop" < "$DIR/mongo.archive.gz" \
  || die "mongorestore failed"

restored="$(pi "docker exec $NAME mongosh --quiet revolt --eval 'JSON.stringify({migration_revision: (db.migrations.findOne()||{}).revision, collections: Object.fromEntries(db.getCollectionNames().map(function(n){return [n, db.getCollection(n).countDocuments()]}))})'")"
printf '%s\n' "$restored" | jq -e . >/dev/null || die "could not read restored counts"

fail=0
while IFS=$'\t' read -r name want; do
  got="$(printf '%s\n' "$restored" | jq -r --arg n "$name" '.collections[$n] // -1')"
  if [ "$got" -ge "$want" ]; then
    printf 'ok   %-32s expected>=%s restored=%s\n' "$name" "$want" "$got"
  else
    printf 'FAIL %-32s expected>=%s restored=%s\n' "$name" "$want" "$got"
    fail=1
  fi
done < <(jq -r '.collections | to_entries[] | [.key, .value] | @tsv' "$DIR/counts.json")

want_rev="$(jq -r .migration_revision "$DIR/counts.json")"
got_rev="$(printf '%s\n' "$restored" | jq -r '.migration_revision // -1')"
if [ "$got_rev" -ge "$want_rev" ]; then
  echo "ok   migration_revision expected>=$want_rev restored=$got_rev"
else
  echo "FAIL migration_revision expected>=$want_rev restored=$got_rev"
  fail=1
fi

[ "$fail" = 0 ] || die "count check failed"
echo "verify-backup: OK"
