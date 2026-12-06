#!/usr/bin/env bash
# Run the Playwright harness on the Pi against the test stack.
#   run.sh [playwright args]     e.g. run.sh --project=chromium specs/smoke.spec.ts
# E2E_* variables in the environment are passed into the container.
# Syncs this directory to the Pi (rsync over ssh; scp is broken there), runs the
# `e2e` compose service (profile e2e) with `npx playwright test <args>`, then copies
# test-results/ and playwright-report/ back here. Exits with Playwright's status.
# Needs a deployed stack whose compose.yaml has the e2e service (teststack/deploy.sh).
# shellcheck disable=SC2029  # client-side expansion of paths and args is intentional
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PI=dietpi@10.0.10.4
COMPOSE_DIR=/opt/compose/dablo-test
REMOTE="$COMPOSE_DIR/e2e"

if ! ssh "$PI" "cd $COMPOSE_DIR && docker compose --profile e2e config --services 2>/dev/null | grep -qx e2e"; then
  echo "no e2e service in $PI:$COMPOSE_DIR/compose.yaml; run teststack/deploy.sh first" >&2
  exit 1
fi

# Create the mount source as dietpi before docker would create it as root.
ssh "$PI" "mkdir -p $REMOTE"
rsync -a --delete \
  --exclude node_modules/ --exclude test-results/ --exclude playwright-report/ \
  "$HERE/" "$PI:$REMOTE/"

args=""
if [ $# -gt 0 ]; then
  args="$(printf '%q ' "$@")"
fi

# Forward E2E_* settings (e.g. E2E_ALLOW_RNNOISE=1) into the container.
envs=""
while IFS= read -r name; do
  envs+="-e $(printf '%q' "$name=${!name}") "
done < <(compgen -e | grep '^E2E_' || true)

# Stale results from an earlier run must not be mistaken for this run's.
ssh "$PI" "rm -rf $REMOTE/test-results $REMOTE/playwright-report"

status=0
ssh "$PI" "cd $COMPOSE_DIR && docker compose --profile e2e run --rm -T $envs e2e npx playwright test $args" || status=$?

for dir in test-results playwright-report; do
  rm -rf "${HERE:?}/$dir"
done
found=0
for dir in test-results playwright-report; do
  if ssh "$PI" "test -d $REMOTE/$dir"; then
    found=1
    rsync -a "$PI:$REMOTE/$dir/" "$HERE/$dir/"
  fi
done
if [ "$found" -eq 0 ]; then
  echo "no results produced (install or startup failed); nothing copied back" >&2
  exit "$status"
fi

echo "results: $HERE/test-results (report: $HERE/playwright-report/index.html)"
exit "$status"
