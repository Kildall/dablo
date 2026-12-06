#!/usr/bin/env bash
# Create a privileged (instance admin) test account on the Pi test stack and print
# the credentials as shell exports on stdout:
#   eval "$(teststack/e2e/make-admin.sh)"
# Needs the stack to run invite_only=true with plan 2's server image, which has the
# admin CLI. Each run leaves one privileged account in the stack's database copy
# (deleted with the stack by destroy.sh). Refuses to run unless GET /api/ reports
# features.invite_only = true. Nothing secret goes to stderr; the password only
# appears in the exports on stdout.
set -euo pipefail

PI=dietpi@10.0.10.4
HOST=dablo-test.kildall.ar
CADDY_IP=10.0.10.91
API_CONTAINER=dablotest_api

die() { echo "make-admin: $*" >&2; exit 1; }

# The session token goes to curl through a 0600 header file, never through argv.
hdr="$(mktemp)"
trap 'rm -f "$hdr"' EXIT

api() { # api METHOD PATH [TOKEN] ; JSON body on stdin (optional); response body on stdout
  local method="$1" path="$2" token="${3:-}" args=()
  if [ -n "$token" ]; then
    printf 'x-session-token: %s\n' "$token" >"$hdr"
    args+=(-H "@$hdr")
  fi
  curl -sS -f --resolve "$HOST:443:$CADDY_IP" -X "$method" \
    -H 'content-type: application/json' ${args[@]+"${args[@]}"} --data-binary @- \
    "https://$HOST/api$path"
}

only="$(curl -sS -f --resolve "$HOST:443:$CADDY_IP" "https://$HOST/api/" | jq -r '.features.invite_only')" \
  || die "could not read https://$HOST/api/"
[ "$only" = "true" ] || die "the stack is not invite_only (features.invite_only=$only); deploy with TEST_INVITE_ONLY=true teststack/deploy.sh"

suffix="$(openssl rand -hex 4)"
code="e2e-admin-$suffix"
username="e2e-admin-$suffix"
email="$username@example.invalid"
password="E2e-$(openssl rand -hex 12)"

# $code is built from random hex above; remote expansion is intended.
# shellcheck disable=SC2029
ssh "$PI" "docker exec $API_CONTAINER ./revolt-delta admin invite create --code $code --max-uses 1" >/dev/null \
  || die "admin invite create failed (is plan 2's server image deployed?)"

jq -n --arg email "$email" --arg password "$password" --arg invite "$code" \
  '{email: $email, password: $password, invite: $invite}' | api POST /auth/account/create >/dev/null \
  || die "account create failed"

token="$(jq -n --arg email "$email" --arg password "$password" \
  '{email: $email, password: $password, friendly_name: "e2e-admin"}' | api POST /auth/session/login \
  | jq -r 'select(.result == "Success") | .token')" || die "login failed"
[ -n "$token" ] || die "login did not return a session token"

jq -n --arg username "$username" '{username: $username}' | api POST /onboard/complete "$token" >/dev/null \
  || die "onboarding failed"

id="$(printf '' | api GET /users/@me "$token" | jq -r '._id')" || die "could not read the new user"
[[ $id =~ ^[0-9A-Za-z]{26}$ ]] || die "the server returned an unexpected user id"

# $id is validated above (26 alphanumerics) and $API_CONTAINER is a constant, so the
# client-side expansion into the remote command line is safe.
# shellcheck disable=SC2029
ssh "$PI" "docker exec $API_CONTAINER ./revolt-delta admin user promote $(printf %q "$id")" >/dev/null \
  || die "admin user promote failed"

printf 'export E2E_ADMIN_EMAIL=%q E2E_ADMIN_PASSWORD=%q\n' "$email" "$password"
