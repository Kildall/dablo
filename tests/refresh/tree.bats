load_pins() { source scripts/refresh/pins.env; }
setup() { load_pins; }

@test "no submodule gitlinks anywhere" {
  run bash -c "git ls-files -s | grep -c '^160000'"
  [ "$output" = "0" ]
}
@test "server differs from upstream only by plan-2 keeper files" {
  allowed='^crates/core/database/src/models/registration_invites/
^crates/delta/src/routes/account/create_account/
^crates/delta/src/routes/admin/
^crates/core/database/src/models/mod\.rs$
^crates/core/database/src/drivers/reference\.rs$
^crates/delta/src/routes/account/create_account\.rs$
^crates/delta/src/routes/mod\.rs$
^crates/delta/src/main\.rs$
^crates/delta/src/cli\.rs$
^crates/delta/src/routes/users/mod\.rs$
^crates/delta/src/routes/users/lookup_user\.rs$
^crates/delta/src/util/ratelimits\.rs$
^crates/services/autumn/src/main\.rs$
^crates/services/autumn/src/api\.rs$
^crates/services/autumn/src/redirect\.rs$
^Revolt\.toml$
^crates/core/config/Revolt\.toml$
^crates/core/database/templates/(verify|reset|deletion|suspension)\.whitelabel\.txt$'
  run git diff --name-only "$SERVER_REF" HEAD:server
  [ "$status" -eq 0 ]
  changed="$output"
  run bash -c "printf '%s\n' \"\$1\" | grep -v -E -f <(printf '%s\n' \"\$2\") || true" _ "$changed" "$allowed"
  [ -z "$output" ]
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
@test "solid-livekit-components differs from the pinned commit only by listed keepers" {
  run git diff --name-only "$SLC_REF" HEAD:web/packages/solid-livekit-components
  [ "$status" -eq 0 ]
  changed="$output"
  run bash -c "printf '%s\n' \"\$1\" | grep -v -E '^\$' | grep -v -x -F -f <(grep -v -E '^(#|\$)' scripts/refresh/slc-keepers.txt) || true" _ "$changed"
  [ -z "$output" ]
}
@test "every listed slc keeper really differs from the pinned commit" {
  run bash -c "comm -13 <(git diff --name-only $SLC_REF HEAD:web/packages/solid-livekit-components | sort) <(grep -v -E '^(#|\$)' scripts/refresh/slc-keepers.txt | sort)"
  [ -z "$output" ]
}
@test "desktop differs from upstream only by assets and listed keepers" {
  run bash -c "git diff --name-only $DESKTOP_REF HEAD:desktop \\
    | grep -v -E '^(\.gitmodules|assets(/|$))' \\
    | grep -v -x -F -f <(grep -v -E '^(#|$)' scripts/refresh/desktop-keepers.txt)"
  [ -z "$output" ]
}
@test "the desktop keeper list has no stale entries" {
  bad=""
  while read -r p; do
    if ! git cat-file -e "HEAD:desktop/$p" 2>/dev/null && ! git cat-file -e "$DESKTOP_REF:$p" 2>/dev/null; then
      bad="$bad [missing everywhere: $p]"
    elif git cat-file -e "HEAD:desktop/$p" 2>/dev/null && git diff --quiet "$DESKTOP_REF:$p" "HEAD:desktop/$p" 2>/dev/null; then
      bad="$bad [identical to upstream: $p]"
    fi
  done < <(grep -v -E '^(#|$)' scripts/refresh/desktop-keepers.txt)
  [ -z "$bad" ] || { echo "stale keeper entries:$bad"; false; }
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
