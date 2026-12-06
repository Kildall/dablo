#!/usr/bin/env bash
# Render (and optionally deploy) the Pi test stack.
#   deploy.sh [--tag TAG] [--server-tag T] [--web-tag T] [--livekit-tag T]
#                                    render, copy to the Pi, pull and start;
#                                    --tag sets all three, the others override one
#   deploy.sh --render-only DIR      render into DIR using TEST_* secrets from the
#                                    environment; no network, nothing touches the Pi
# shellcheck disable=SC2016,SC2029,SC2087  # client-side expansion and literal ${} for envsubst are intentional
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PI=dietpi@10.0.10.4
COMPOSE_DIR=/opt/compose/dablo-test
DATA_DIR=/opt/stacks/dablo-test
TAG=refresh
SERVER_TAG=""
WEB_TAG=""
LIVEKIT_TAG=""
RENDER_ONLY=""

while [ $# -gt 0 ]; do
  case "$1" in
    --tag) TAG="${2:?--tag needs a value}"; shift 2 ;;
    --server-tag) SERVER_TAG="${2:?--server-tag needs a value}"; shift 2 ;;
    --web-tag) WEB_TAG="${2:?--web-tag needs a value}"; shift 2 ;;
    --livekit-tag) LIVEKIT_TAG="${2:?--livekit-tag needs a value}"; shift 2 ;;
    --render-only) RENDER_ONLY="${2:?--render-only needs a directory}"; shift 2 ;;
    *) echo "usage: $0 [--tag TAG] [--server-tag T] [--web-tag T] [--livekit-tag T] | --render-only DIR" >&2; exit 2 ;;
  esac
done

TEST_INVITE_ONLY="${TEST_INVITE_ONLY:-false}"
SECRET_VARS=(TEST_LIVEKIT_KEY TEST_LIVEKIT_SECRET TEST_FILES_ENCRYPTION_KEY TEST_MINIO_PASSWORD TEST_RABBIT_PASSWORD)

case "$TEST_INVITE_ONLY" in true|false) ;; *) echo "TEST_INVITE_ONLY must be true or false" >&2; exit 2 ;; esac
export TEST_INVITE_ONLY

# render DIR: needs the five TEST_* secrets in the environment.
render() {
  local out="$1" v
  for v in "${SECRET_VARS[@]}"; do
    [ -n "${!v:-}" ] || { echo "missing $v" >&2; return 1; }
    export "${v?}"
  done
  mkdir -p "$out"
  DABLO_SERVER_TAG="${SERVER_TAG:-$TAG}" DABLO_WEB_TAG="${WEB_TAG:-$TAG}" DABLO_LIVEKIT_TAG="${LIVEKIT_TAG:-$TAG}" \
    envsubst '${DABLO_SERVER_TAG} ${DABLO_WEB_TAG} ${DABLO_LIVEKIT_TAG}' <"$HERE/compose.yaml" >"$out/compose.yaml"
  cp "$HERE/Caddyfile" "$HERE/Dockerfile.caddy" "$out/"
  envsubst "$(printf '${%s} ' "${SECRET_VARS[@]}" TEST_INVITE_ONLY)" <"$HERE/Revolt.toml.tmpl" >"$out/Revolt.toml"
  envsubst "$(printf '${%s} ' "${SECRET_VARS[@]}")" <"$HERE/livekit.yml.tmpl" >"$out/livekit.yml"
  # Containers run as non-root (uid 65532), so these must be world-readable.
  chmod 644 "$out/Revolt.toml" "$out/livekit.yml"
}

if [ -n "$RENDER_ONLY" ]; then
  render "$RENDER_ONLY"
  exit 0
fi

# ---- real deployment (not exercised by tests) ----
export PATH="/opt/homebrew/bin:$PATH"
export LIMA_HOME="$HOME/.colima/_lima"

# Load an existing .env from the Pi, or create it on first run.
# Distinguish "no .env yet" (test -f fails, ssh exits 1) from an ssh failure (abort).
if ssh "$PI" "test -f $COMPOSE_DIR/.env"; then
  env_text="$(ssh "$PI" "cat $COMPOSE_DIR/.env")"
elif [ "$?" -eq 1 ]; then
  env_text=""
else
  echo "ssh to $PI failed; refusing to regenerate secrets" >&2
  exit 1
fi
if [ -n "$env_text" ]; then
  while IFS= read -r line; do
    case "$line" in
      [A-Z_]*=*) export "${line%%=*}=${line#*=}" ;;
    esac
  done <<<"$env_text"
else
  # Two values come from the live stack on the VM; they are never printed.
  enc="$(colima ssh -- sudo cat /opt/stacks/dablo/Revolt.toml \
    | awk '/^\[/{s=$0} s=="[files]" && /^encryption_key[ ]*=/{gsub(/^[^"]*"|"[^"]*$/,""); print; exit}')"
  cf="$(colima ssh -- sudo cat /opt/compose/dablo/.env \
    | awk -F= '$1=="CLOUDFLARE_API_TOKEN"{sub(/^[^=]*=/,""); gsub(/^["'\'']|["'\'']$/,""); print; exit}')"
  [ -n "$enc" ] && [ -n "$cf" ] || { echo "could not read live secrets from the VM" >&2; exit 1; }
  TEST_LIVEKIT_KEY="lk$(openssl rand -hex 6)"
  TEST_LIVEKIT_SECRET="$(openssl rand -hex 24)"
  TEST_FILES_ENCRYPTION_KEY="$enc"
  TEST_MINIO_PASSWORD="$(openssl rand -hex 16)"
  TEST_RABBIT_PASSWORD="$(openssl rand -hex 16)"
  CLOUDFLARE_API_TOKEN="$cf"
  export TEST_LIVEKIT_KEY TEST_LIVEKIT_SECRET TEST_FILES_ENCRYPTION_KEY TEST_MINIO_PASSWORD TEST_RABBIT_PASSWORD CLOUDFLARE_API_TOKEN
  ssh "$PI" "umask 077; mkdir -p $COMPOSE_DIR && cat > $COMPOSE_DIR/.env" <<EOF
TEST_LIVEKIT_KEY=$TEST_LIVEKIT_KEY
TEST_LIVEKIT_SECRET=$TEST_LIVEKIT_SECRET
TEST_FILES_ENCRYPTION_KEY=$TEST_FILES_ENCRYPTION_KEY
TEST_MINIO_PASSWORD=$TEST_MINIO_PASSWORD
TEST_RABBIT_PASSWORD=$TEST_RABBIT_PASSWORD
CLOUDFLARE_API_TOKEN=$CLOUDFLARE_API_TOKEN
EOF
  ssh "$PI" "chmod 600 $COMPOSE_DIR/.env"
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
render "$tmp"

ssh "$PI" "mkdir -p $COMPOSE_DIR $DATA_DIR/config $DATA_DIR/mongo $DATA_DIR/minio $DATA_DIR/caddy-data $DATA_DIR/caddy-config"
rsync -a "$tmp/compose.yaml" "$tmp/Caddyfile" "$tmp/Dockerfile.caddy" "$PI:$COMPOSE_DIR/"
rsync -a --chmod=F644 "$tmp/Revolt.toml" "$tmp/livekit.yml" "$PI:$DATA_DIR/config/"
ssh "$PI" "cd $COMPOSE_DIR && docker compose pull --ignore-buildable && docker compose up -d --build && docker compose restart api events autumn january crond voice-ingress"
