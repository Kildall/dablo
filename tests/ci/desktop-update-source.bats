@test "the app updates from Kildall/dablo" { grep -q 'repo: "Kildall/dablo"' desktop/src/main.ts; }

@test "the forge publisher is dablo's repo, not upstream's" {
  grep -q 'owner: "Kildall"' desktop/forge.config.ts
  grep -q 'name: "dablo"' desktop/forge.config.ts
  ! grep -q 'for-desktop' desktop/forge.config.ts
}

@test "package.json version and repository are upstream's (never bumped in the tree)" {
  . scripts/refresh/pins.env
  git rev-parse -q --verify "$DESKTOP_REF" >/dev/null || skip "upstream refs not fetched"
  [ "$(jq -r .version desktop/package.json)" = "$(git show "$DESKTOP_REF:package.json" | jq -r .version)" ]
  [ "$(jq -r .repository desktop/package.json)" = "stoatchat/desktop" ]
}
