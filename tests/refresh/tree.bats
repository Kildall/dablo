load_pins() { source scripts/refresh/pins.env; }
@test "no submodule gitlinks anywhere" {
  run bash -c "git ls-files -s | grep -c '^160000'"
  [ "$output" = "0" ]
}
@test "server tree equals upstream v0.16.5" {
  run git diff --quiet refs/upstream/server/v0.16.5 HEAD:server
  [ "$status" -eq 0 ]
}
@test "livekit tree equals upstream v1.9.14" {
  run git diff --quiet refs/upstream/livekit/v1.9.14 HEAD:livekit
  [ "$status" -eq 0 ]
}
@test "web differs from upstream only by submodule plumbing" {
  run bash -c "git diff --name-only refs/upstream/web/stoat-for-web-v0.18.3 HEAD:web | grep -v -E '^(\.gitmodules|packages/client/assets|packages/solid-livekit-components(/|$))'"
  [ -z "$output" ]
}
@test "solid-livekit-components equals the pinned commit" {
  run git diff --quiet a67176da7f0580ea9fdad22e58a963668f047fca HEAD:web/packages/solid-livekit-components
  [ "$status" -eq 0 ]
}
@test "desktop differs from upstream only by assets and .gitmodules" {
  run bash -c "git diff --name-only refs/upstream/desktop/v1.6.0 HEAD:desktop | grep -v -E '^(\.gitmodules|assets(/|$))'"
  [ -z "$output" ]
}
@test "the vendored SDK and lingui fork are gone" {
  [ ! -e web/packages/stoat.js ]
  [ ! -e web/packages/js-lingui-solid ]
}
@test "dablo-owned files survived" {
  [ -f docker-compose.yml ] && [ -d config ] && [ -d android ] && [ -d ios ]
}
