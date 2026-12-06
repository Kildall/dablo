#!/usr/bin/env bash
# Run the live desktop checks (teststack/desktop-e2e/playwright.live.config.ts) on the
# Pi against the test stack, inside the stack's `e2e` compose service.
#   pi-e2e.sh <dir with the unpacked e2e-linux-arm64 build> [playwright args]
# The build dir is the one holding the `stoat-desktop` executable (Stoat-linux-arm64/).
# Syncs teststack/desktop-e2e/ to the Pi, teststack/e2e/lib/ into its .e2e-lib/ and the
# build into its app/ (rsync over ssh; scp is broken there), runs Playwright under
# xvfb with the directory mounted at /dwork, then copies test-results/ and
# playwright-report/ back. E2E_* variables are passed into the container.
# Exits with Playwright's status.
# It neither takes the test-stack lock nor deploys: the caller does both first
# (teststack/deploy.sh). It changes no shared file on the Pi.
# shellcheck disable=SC2029  # client-side expansion of paths and args is intentional
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HARNESS="$ROOT/teststack/desktop-e2e"
LIB="$ROOT/teststack/e2e/lib"
PI=dietpi@10.0.10.4
COMPOSE_DIR=/opt/compose/dablo-test
REMOTE="$COMPOSE_DIR/desktop-e2e"
# --use-fake-ui-for-media-stream is left out on purpose: it makes Chromium grant
# media itself, bypassing the app's permission handler.
APP_ARGS="--no-sandbox --use-fake-device-for-media-stream"
# xvfb-run's default screen is 640x480x8.
XVFB_SCREEN="-screen 0 1280x800x24"

if [ $# -lt 1 ]; then
  echo "usage: $0 <dir with the unpacked e2e-linux-arm64 build> [playwright args]" >&2
  exit 2
fi
build="${1%/}"
shift
if [ ! -x "$build/stoat-desktop" ]; then
  echo "no executable stoat-desktop in $build" >&2
  exit 2
fi

if ! ssh "$PI" "cd $COMPOSE_DIR && docker compose --profile e2e config --services 2>/dev/null | grep -qx e2e"; then
  echo "no e2e service in $PI:$COMPOSE_DIR/compose.yaml; run teststack/deploy.sh first" >&2
  exit 1
fi

# Create the mount source as dietpi before docker would create it as root.
ssh "$PI" "mkdir -p $REMOTE/.e2e-lib $REMOTE/app"
rsync -a --delete \
  --exclude node_modules/ --exclude test-results/ --exclude playwright-report/ \
  --exclude .e2e-lib/ --exclude app/ \
  "$HARNESS/" "$PI:$REMOTE/"
rsync -a --delete "$LIB/" "$PI:$REMOTE/.e2e-lib/"
rsync -a --delete "$build/" "$PI:$REMOTE/app/"

args=""
if [ $# -gt 0 ]; then
  args="$(printf '%q ' "$@")"
fi

envs=""
while IFS= read -r name; do
  envs+="-e $(printf '%q' "$name=${!name}") "
done < <(compgen -e | grep '^E2E_' || true)

status=0
ssh "$PI" "cd $COMPOSE_DIR && docker compose --profile e2e run --rm -T \
  -w /dwork -v $REMOTE:/dwork \
  -e DESKTOP_APP=/dwork/app/stoat-desktop -e $(printf '%q' "DESKTOP_EXTRA_ARGS=$APP_ARGS") $envs \
  e2e xvfb-run -a -s $(printf '%q' "$XVFB_SCREEN") npx playwright test -c playwright.live.config.ts $args" || status=$?

for dir in test-results playwright-report; do
  rm -rf "${HARNESS:?}/$dir"
  if ssh "$PI" "test -d $REMOTE/$dir"; then
    rsync -a "$PI:$REMOTE/$dir/" "$HARNESS/$dir/"
  fi
done

echo "results: $HARNESS/test-results (report: $HARNESS/playwright-report/index.html)"
exit "$status"
