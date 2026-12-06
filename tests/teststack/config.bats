#!/usr/bin/env bats
# Config guards for the Pi test stack: it must be unable to reach real users.

setup() {
  export TEST_LIVEKIT_KEY=dummykey TEST_LIVEKIT_SECRET=dummysecretdummysecretdummysecret00
  export TEST_FILES_ENCRYPTION_KEY=ZHVtbXlkdW1teWR1bW15ZHVtbXlkdW1teWR1bW15ZHU=
  export TEST_MINIO_PASSWORD=dummyminio TEST_RABBIT_PASSWORD=dummyrabbit
  export CLOUDFLARE_API_TOKEN=dummycf
  REPO="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  R="$BATS_TMPDIR/r"
  rm -rf "$R"
  "$REPO/teststack/deploy.sh" --render-only "$R"
  # The guard test needs tomllib (python >= 3.11); /usr/bin/python3 on macOS is 3.9.
  PY=python3
  if ! python3 -c 'import tomllib' 2>/dev/null; then
    for p in /opt/homebrew/bin/python3 "$HOME"/.local/share/uv/python/*/bin/python3; do
      if [ -x "$p" ] && "$p" -c 'import tomllib' 2>/dev/null; then PY="$p"; break; fi
    done
  fi
}

@test "no service that can reach real users" {
  run yq '.services | keys | .[]' "$R/compose.yaml"
  [[ "$output" != *pushd* ]] && [[ "$output" != *tunnel* ]] && [[ "$output" != *cloudflared* ]]
}
@test "rendered Revolt.toml has no SMTP host, push credentials or Sentry DSN" {
  run "$PY" -c 'import sys,tomllib; c=tomllib.load(open(sys.argv[1],"rb"))
assert not c.get("api",{}).get("smtp",{}).get("host")
assert not c.get("pushd",{}).get("vapid",{}).get("private_key")
assert not c.get("pushd",{}).get("fcm",{}).get("private_key")
assert not c.get("pushd",{}).get("apn",{}).get("pkcs8")
assert not any(c.get("sentry",{}).values())' "$R/Revolt.toml"
  [ "$status" -eq 0 ]
}
@test "no hostname of the live instance appears anywhere" {
  run grep -rn -E 'dablo\.kildall\.ar|turn\.kildall\.ar' "$R"
  [ "$status" -ne 0 ]
}
@test "every container name is prefixed and none collides with live" {
  run bash -c "yq '.services[].container_name' '$R/compose.yaml' | grep -v '^dablotest_'"
  [ -z "$output" ]
}
@test "no host-published ports" {
  run yq '[.services[] | select(has("ports"))] | length' "$R/compose.yaml"
  [ "$output" = "0" ]
}
@test "every macvlan service pins ip and mac" {
  run yq '[.services[] | select(.networks | has("lan-macvlan")) | .networks."lan-macvlan" | select((has("ipv4_address") and has("mac_address")) | not)] | length' "$R/compose.yaml"
  [ "$output" = "0" ]
}
@test "images use the requested tag, never latest" {
  run grep -c 'ghcr.io/kildall/dablo-.*:latest' "$R/compose.yaml"
  [ "$output" = "0" ]
}
@test "rendered files contain no unexpanded placeholders" {
  run grep -rn '\${' "$R/Revolt.toml" "$R/livekit.yml"
  [ "$status" -ne 0 ]
}
