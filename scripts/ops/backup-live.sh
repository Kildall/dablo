#!/usr/bin/env bash
# Hot backup of the live dablo (Stoat/Revolt) instance running in the Colima VM.
# Usage: backup-live.sh [--dest DIR]
# Writes DIR/<UTC timestamp>/ and prints that directory on the last stdout line.
# The live stack is only read, never stopped. Output contains secrets (.env,
# Revolt.toml, livekit.yml): files are created with umask 077 and contents are
# never printed.
set -euo pipefail
umask 077

# Locate colima/limactl via PATH; just make sure Homebrew and lima are on it.
export PATH="$PATH:/opt/homebrew/bin"
export LIMA_HOME="${LIMA_HOME:-$HOME/.colima/_lima}"

DEST="/Volumes/Tarismo/backups/dablo-refresh"
MIN_FREE_KB=$((5 * 1024 * 1024))

while [ $# -gt 0 ]; do
  case "$1" in
    --dest) DEST="${2:?--dest needs a directory}"; shift 2 ;;
    *) echo "usage: $0 [--dest DIR]" >&2; exit 2 ;;
  esac
done

die() { echo "backup-live: $*" >&2; exit 1; }

# Mount guard: a destination under /Volumes/<name> requires that volume mounted.
case "$DEST" in
  */Volumes/*)
    vol="${DEST%%/Volumes/*}/Volumes/$(printf '%s' "${DEST#*/Volumes/}" | cut -d/ -f1)"
    mount | grep -qF " on $vol " || die "volume $vol is not mounted"
    ;;
esac

mkdir -p "$DEST"
free_kb="$(df -Pk "$DEST" | awk 'NR==2 {print $4}')"
[ "${free_kb:-0}" -ge "$MIN_FREE_KB" ] || die "free space ${free_kb:-0} KiB is under 5 GiB"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
FINAL="$DEST/$stamp"
PARTIAL="$FINAL.partial"
[ ! -e "$FINAL" ] || die "$FINAL already exists"
mkdir "$PARTIAL"
trap 'rm -rf "$PARTIAL"' EXIT

vm() { colima ssh -- "$@"; }

# A truncated stream still leaves a non-empty file: test the gzip layer and read
# the whole tar listing. Only the listing's exit status is used, never its output.
check_tarball() {
  gzip -t "$1" || die "$(basename "$1") is not valid gzip"
  tar -tzf "$1" >/dev/null 2>&1 || die "$(basename "$1") is not a readable tar archive"
}

echo "backup-live: collecting collection counts" >&2
counts_tmp="$(vm docker exec revolt_database mongosh --quiet revolt --eval \
  'JSON.stringify({migration_revision: db.migrations.findOne().revision, collections: Object.fromEntries(db.getCollectionNames().map(function(n){return [n, db.getCollection(n).countDocuments()]}))})')"
printf '%s\n' "$counts_tmp" | jq -e '.migration_revision != null and (.collections | length) > 0' >/dev/null \
  || die "could not read counts"
printf '%s\n' "$counts_tmp" | jq -c . > "$PARTIAL/counts.json"

echo "backup-live: dumping mongo" >&2
vm docker exec revolt_database mongodump --archive --gzip --db revolt > "$PARTIAL/mongo.archive.gz" \
  || die "mongodump failed"
[ -s "$PARTIAL/mongo.archive.gz" ] || die "mongo dump is empty"
gzip -t "$PARTIAL/mongo.archive.gz" || die "mongo dump is not valid gzip"

echo "backup-live: archiving /opt/stacks/dablo (without data/db)" >&2
vm sudo nice tar -C /opt/stacks --exclude=dablo/data/db -czf - dablo > "$PARTIAL/stacks-dablo.tar.gz" \
  || die "stacks tar failed"
[ -s "$PARTIAL/stacks-dablo.tar.gz" ] || die "stacks archive is empty"
check_tarball "$PARTIAL/stacks-dablo.tar.gz"

echo "backup-live: archiving /opt/compose/dablo" >&2
vm sudo nice tar -C /opt/compose -czf - dablo > "$PARTIAL/compose-dablo.tar.gz" \
  || die "compose tar failed"
[ -s "$PARTIAL/compose-dablo.tar.gz" ] || die "compose archive is empty"
check_tarball "$PARTIAL/compose-dablo.tar.gz"

echo "backup-live: recording image digests" >&2
# One line per container: name, image reference, registry digests (RepoDigests,
# comma-separated) and the local image ID. An image that was loaded with
# `docker load` and never pulled has no registry digest: the column reads "none".
vm sh -c "for c in \$(docker ps --format '{{.Names}}' | grep '^revolt_'); do \
  ref=\$(docker inspect --format '{{.Config.Image}}' \$c) || exit 1; \
  id=\$(docker inspect --format '{{.Image}}' \$c) || exit 1; \
  dig=\$(docker image inspect --format '{{join .RepoDigests \",\"}}' \$id) || exit 1; \
  echo \"\$c \$ref \${dig:-none} \$id\"; \
done" \
  | awk 'NF==4 {printf "%s\t%s\t%s\t%s\n", $1, $2, $3, $4}' > "$PARTIAL/image-digests.txt" \
  || die "image digest query failed"
[ -s "$PARTIAL/image-digests.txt" ] || die "no image digests recorded"
if grep -q "$(printf '\tnone\t')" "$PARTIAL/image-digests.txt"; then
  echo "backup-live: warning: some images have no registry digest (loaded, not pulled)" >&2
fi

trap - EXIT
mv "$PARTIAL" "$FINAL"
find "$FINAL" -type f -exec stat -f "%z %N" {} + >&2
echo "$FINAL"
