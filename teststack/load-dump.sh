#!/usr/bin/env bash
# Load a live-database dump (from the Task 7 backup) into the Pi test stack.
#   load-dump.sh <backup-dir>      backup-dir holds mongo.archive.gz
# Stops the services that talk to the database, drops db `revolt`, restores the
# archive, and starts them again; the API then runs upstream's migrations on boot.
set -euo pipefail

PI=dietpi@10.0.10.4
COMPOSE_DIR=/opt/compose/dablo-test
DB_SERVICES="api events crond voice-ingress autumn january"

DIR="${1:?usage: $0 <backup-dir>}"
ARCHIVE="$DIR/mongo.archive.gz"
[ -s "$ARCHIVE" ] || { echo "no $ARCHIVE" >&2; exit 1; }
# Check before anything is stopped or dropped: a truncated archive would leave the stack empty.
gzip -t "$ARCHIVE" || { echo "$ARCHIVE is not valid gzip" >&2; exit 1; }

echo "stopping: $DB_SERVICES"
ssh "$PI" "cd $COMPOSE_DIR && docker compose stop $DB_SERVICES"

echo "dropping database revolt"
ssh "$PI" "docker exec dablotest_database mongosh --quiet revolt --eval 'db.dropDatabase().ok'"

echo "restoring $ARCHIVE"
ssh "$PI" "docker exec -i dablotest_database mongorestore --archive --gzip --nsInclude='revolt.*'" <"$ARCHIVE"

echo "starting: $DB_SERVICES"
ssh "$PI" "cd $COMPOSE_DIR && docker compose start $DB_SERVICES"
