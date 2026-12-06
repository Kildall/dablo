load_pins() { source scripts/refresh/pins.env; }
setup() { load_pins; }

@test "no submodule gitlinks anywhere" {
  run bash -c "git ls-files -s | grep -c '^160000'"
  [ "$output" = "0" ]
}
@test "server tree equals the pinned upstream" {
  run git diff --quiet "$SERVER_REF" HEAD:server
  [ "$status" -eq 0 ]
}
@test "livekit tree equals the pinned upstream" {
  run git diff --quiet "$LIVEKIT_REF" HEAD:livekit
  [ "$status" -eq 0 ]
}
@test "web differs from upstream only by plumbing and listed keepers" {
  run bash -c "git diff --name-only $WEB_REF HEAD:web \
    | grep -v -E '^(\.gitmodules|packages/client/assets(/|\$)|packages/solid-livekit-components(/|\$))' \
    | grep -v -x -F -f <(grep -v -E '^(#|\$)' scripts/refresh/web-keepers.txt)"
  [ -z "$output" ]
}
@test "every listed keeper really differs from upstream" {
  run bash -c "comm -13 <(git diff --name-only $WEB_REF HEAD:web | sort) <(grep -v -E '^(#|\$)' scripts/refresh/web-keepers.txt | sort)"
  [ -z "$output" ]
}
@test "generated i18n catalogs are never edited" {
  run git diff --name-only "$WEB_REF" HEAD:web -- packages/client/components/i18n/catalogs
  [ -z "$output" ]
}
@test "solid-livekit-components equals the pinned commit" {
  run git diff --quiet "$SLC_REF" HEAD:web/packages/solid-livekit-components
  [ "$status" -eq 0 ]
}
@test "desktop differs from upstream only by assets and .gitmodules" {
  run bash -c "git diff --name-only $DESKTOP_REF HEAD:desktop | grep -v -E '^(\.gitmodules|assets(/|\$))'"
  [ -z "$output" ]
}
@test "no .gitmodules remain in web/ or desktop/" {
  [ ! -e web/.gitmodules ]
  [ ! -e desktop/.gitmodules ]
}
@test "the vendored SDK and lingui fork are gone" {
  [ ! -e web/packages/stoat.js ]
  [ ! -e web/packages/js-lingui-solid ]
}
@test "dablo-owned files survived" {
  [ -f docker-compose.yml ] && [ -d config ] && [ -d android ] && [ -d ios ]
}
