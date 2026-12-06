#!/usr/bin/env bash
# Remove the Pi test stack: containers, networks, data and the stack dir (incl. .env).
set -euo pipefail

PI=dietpi@10.0.10.4
echo "This deletes the dablo-test stack and /opt/stacks/dablo-test on the Pi."
echo "Type 'destroy' to continue:"
read -r answer
[ "$answer" = "destroy" ] || { echo "aborted" >&2; exit 1; }

ssh "$PI" 'set -e
if [ -f /opt/compose/dablo-test/compose.yaml ]; then
  cd /opt/compose/dablo-test && docker compose down --remove-orphans
fi
docker network rm dablotest_net 2>/dev/null || true
sudo rm -rf /opt/stacks/dablo-test /opt/compose/dablo-test'
