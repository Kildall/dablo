#!/usr/bin/env bash
# Create the registration invites that e2e/specs/invites.spec.ts needs, through the
# admin CLI in the test stack's API container, and print them as export lines:
#   eval "$(teststack/invites-prepare.sh)" && teststack/e2e/run.sh specs/invites.spec.ts
# Each run creates fresh codes e2e<epoch><suffix>:
#   E2E_INVITE_VALID    --max-uses 10
#   E2E_INVITE_ONCE     --max-uses 1 (a spec run uses it up: prepare again before the next run)
#   E2E_INVITE_EXPIRED  --expires 2020-01-01T00:00:00Z
#   E2E_INVITE_REVOKED  created, then revoked
# stdout carries only the export lines, printed after every CLI call succeeded; CLI
# output and errors go to stderr. Exits non-zero, with nothing on stdout, if any call fails.
set -euo pipefail

PI=dietpi@10.0.10.4
API=dablotest_api

stamp="$(date +%s)"
valid="e2e${stamp}valid"
once="e2e${stamp}once"
expired="e2e${stamp}expired"
revoked="e2e${stamp}revoked"

# admin ARGS...: one admin CLI call in the API container (the image's WorkingDir is
# /home/nonroot and its Cmd is ./revolt-delta; distroless, so no shell). Arguments are
# plain [A-Za-z0-9_:-] words, so ssh's re-joining of them needs no quoting.
admin() {
  echo "+ revolt-delta admin $*" >&2
  # shellcheck disable=SC2029  # client-side expansion is intentional
  ssh "$PI" docker exec "$API" ./revolt-delta admin "$@" >&2
}

admin invite create --code "$valid" --max-uses 10
admin invite create --code "$once" --max-uses 1
admin invite create --code "$expired" --expires 2020-01-01T00:00:00Z
admin invite create --code "$revoked"
admin invite revoke "$revoked"

printf 'export %s=%s\n' \
  E2E_INVITE_VALID "$valid" \
  E2E_INVITE_ONCE "$once" \
  E2E_INVITE_EXPIRED "$expired" \
  E2E_INVITE_REVOKED "$revoked"
