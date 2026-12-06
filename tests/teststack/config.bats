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
  [ "$status" -eq 0 ]
  [[ "$output" == *api* ]]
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
  [ -s "$R/compose.yaml" ] && [ -s "$R/Caddyfile" ] && [ -s "$R/Revolt.toml" ] && [ -s "$R/livekit.yml" ]
  run grep -rn -E 'dablo\.kildall\.ar|turn\.kildall\.ar' "$R"
  [ "$status" -ne 0 ]
}
@test "every container name is prefixed and none collides with live" {
  run yq '.services[].container_name' "$R/compose.yaml"
  [ "$status" -eq 0 ]
  [[ "$output" == *dablotest_api* ]]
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
@test "configs mounted into non-root containers are world-readable, livekit keys quoted" {
  # GNU stat first: on Linux, BSD-style `stat -f` succeeds but prints filesystem info.
  [ "$(stat -c %a "$R/Revolt.toml" 2>/dev/null || stat -f %Lp "$R/Revolt.toml")" = "644" ]
  [ "$(stat -c %a "$R/livekit.yml" 2>/dev/null || stat -f %Lp "$R/livekit.yml")" = "644" ]
  run yq '.keys | keys | .[0] | tag' "$R/livekit.yml"
  [ "$output" = "!!str" ]
}
@test "invite_only defaults to false" {
  run "$PY" -c 'import sys,tomllib; assert tomllib.load(open(sys.argv[1],"rb"))["api"]["registration"]["invite_only"] is False' "$R/Revolt.toml"
  [ "$status" -eq 0 ]
}
@test "TEST_INVITE_ONLY=true renders invite_only = true" {
  TEST_INVITE_ONLY=true "$REPO/teststack/deploy.sh" --render-only "$R/t"
  run "$PY" -c 'import sys,tomllib; assert tomllib.load(open(sys.argv[1],"rb"))["api"]["registration"]["invite_only"] is True' "$R/t/Revolt.toml"
  [ "$status" -eq 0 ]
}
@test "TEST_INVITE_ONLY rejects anything but true or false" {
  TEST_INVITE_ONLY=yes run "$REPO/teststack/deploy.sh" --render-only "$R/y"
  [ "$status" -eq 2 ]
}
@test "no voso_legacy keys" { run grep -c voso "$R/Revolt.toml"; [ "$output" = "0" ]; }
@test "the control network has no gateway" {
  run yq '.networks.dablotest_e2ectl.internal' "$R/compose.yaml"
  [ "$output" = "true" ]
}
@test "only e2e-peer has NET_ADMIN" {
  run yq '[.services[] | select(.cap_add)] | length' "$R/compose.yaml"
  [ "$output" = "1" ]
  run yq '.services | to_entries | .[] | select(.value.cap_add) | .key + " " + (.value.cap_add | join(","))' "$R/compose.yaml"
  [ "$output" = "e2e-peer NET_ADMIN" ]
}
@test "web serves the RNNoise worklet itself" {
  run yq '.services.web.environment.VITE_RNNOISE_WORKLET_CDN_URL' "$R/compose.yaml"
  [ "$output" = "https://dablo-test.kildall.ar/rnnoise/" ]
}
@test "no external CDN in the rendered stack" {
  run grep -rn 'jsdelivr' "$R"
  [ "$status" -ne 0 ]
}
