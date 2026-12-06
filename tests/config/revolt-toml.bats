#!/usr/bin/env bats
# Guards for the live-instance config template.

setup() {
  REPO="$(cd "$BATS_TEST_DIRNAME/../.." && pwd)"
  PY=python3
  if ! python3 -c 'import tomllib' 2>/dev/null; then
    for p in /opt/homebrew/bin/python3 "$HOME"/.local/share/uv/python/*/bin/python3; do
      if [ -x "$p" ] && "$p" -c 'import tomllib' 2>/dev/null; then PY="$p"; break; fi
    done
  fi
}

@test "config/Revolt.toml parses and requires invites" {
  run "$PY" -c 'import sys,tomllib; assert tomllib.load(open(sys.argv[1],"rb"))["api"]["registration"]["invite_only"] is True' "$REPO/config/Revolt.toml"
  [ "$status" -eq 0 ]
}
@test "config/Revolt.toml has no voso_legacy keys" {
  run grep -c voso "$REPO/config/Revolt.toml"
  [ "$output" = "0" ]
}
