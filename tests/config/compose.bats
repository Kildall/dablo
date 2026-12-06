#!/usr/bin/env bats
# Guards for the root docker-compose.yml and config/: they must describe the same
# stack as teststack/ (the tested reference) and never default to :latest.

setup() {
  REPO="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  PY=python3
  if ! python3 -c 'import tomllib' 2>/dev/null; then
    for p in /opt/homebrew/bin/python3 "$HOME"/.local/share/uv/python/*/bin/python3; do
      if [ -x "$p" ] && "$p" -c 'import tomllib' 2>/dev/null; then PY="$p"; break; fi
    done
  fi
}

@test "same services as the test stack, apart from its e2e runners" {
  run diff <(yq '.services | keys | .[]' "$REPO/docker-compose.yml" | sort) \
           <(yq '.services | keys | .[]' "$REPO/teststack/compose.yaml" | grep -v '^e2e' | sort)
  [ "$status" -eq 0 ]
}
@test "every dablo image takes its tag from a required variable, none is latest" {
  run bash -c "yq '.services[].image' '$REPO/docker-compose.yml' | grep 'ghcr.io/kildall/dablo-'"
  [ "$status" -eq 0 ]
  [ "${#lines[@]}" -eq 8 ]
  for image in "${lines[@]}"; do
    [[ "$image" =~ :\$\{DABLO_(LIVEKIT_)?TAG:\? ]]
  done
  run grep -c ':latest' "$REPO/docker-compose.yml"
  [ "$output" = "0" ]
}
@test ".env.example names every variable the compose file reads" {
  for v in $(grep -o '\${[A-Z_]*' "$REPO/docker-compose.yml" | tr -d '${' | sort -u); do
    grep -q "^$v=" "$REPO/.env.example" || { echo "missing $v"; false; }
  done
}
@test "mongo is a pinned single-node replica set and Revolt.toml connects to it" {
  [ "$(yq '.services.database.image' "$REPO/docker-compose.yml")" = "mongo:8.2.9" ]
  run yq '.services.database.command | join(" ")' "$REPO/docker-compose.yml"
  [[ "$output" == *"--replSet rs0"* ]]
  run "$PY" -c 'import sys,tomllib; assert "replicaSet=rs0" in tomllib.load(open(sys.argv[1],"rb"))["database"]["mongodb"]' "$REPO/config/Revolt.toml"
  [ "$status" -eq 0 ]
}
@test "web is upstream's container: port 5000, VITE_* only, worklet URL ends in a slash" {
  run grep -c 'reverse_proxy web:5000' "$REPO/config/Caddyfile"
  [ "$output" = "1" ]
  [ "$(yq '.services.web | has("volumes")' "$REPO/docker-compose.yml")" = "false" ]
  run yq '.services.web.environment.VITE_RNNOISE_WORKLET_CDN_URL' "$REPO/docker-compose.yml"
  [[ "$output" == */rnnoise/ ]]
}
@test "Caddy has the test stack's routes and no root-relative autumn workaround" {
  run diff <(grep -E '^\s+(handle|uri|reverse_proxy)' "$REPO/config/Caddyfile") \
           <(grep -E '^\s+(handle|uri|reverse_proxy)' "$REPO/teststack/Caddyfile")
  [ "$status" -eq 0 ]
  run grep -c -E '/(attachments|avatars)' "$REPO/config/Caddyfile"
  [ "$output" = "0" ]
}
@test "the LiveKit key and secret agree between Revolt.toml and livekit.yml" {
  run "$PY" -c 'import sys,tomllib; n=tomllib.load(open(sys.argv[1],"rb"))["api"]["livekit"]["nodes"]["worldwide"]; print(n["key"]); print(n["secret"])' "$REPO/config/Revolt.toml"
  [ "$status" -eq 0 ]
  key="${lines[0]}" secret="${lines[1]}"
  [ "${#secret}" -ge 32 ]
  [ "$(yq ".keys.\"$key\"" "$REPO/config/livekit.yml")" = "$secret" ]
  [ "$(yq '.webhook.api_key' "$REPO/config/livekit.yml")" = "$key" ]
}
@test "LiveKit publishes the ports its config uses" {
  run yq '.services.livekit.ports | join(" ")' "$REPO/docker-compose.yml"
  [[ "$output" == *"$(yq '.rtc.tcp_port' "$REPO/config/livekit.yml")/tcp"* ]]
  [[ "$output" == *"$(yq '.rtc.port_range_start' "$REPO/config/livekit.yml")-$(yq '.rtc.port_range_end' "$REPO/config/livekit.yml")/udp"* ]]
}
