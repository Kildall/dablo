#!/usr/bin/env bats
# docker/web.Dockerfile must equal web/Dockerfile except for the documented
# differences below. An upstream Dockerfile change therefore fails this test
# until it is mirrored into docker/web.Dockerfile.
#
# Documented differences:
#   1. Build context is the repo root, so COPY sources that read from web/ gain
#      a "web/" prefix (package.json, pnpm-*.yaml, packages/, patches/, docker/*).
#   2. The brand layer: a comment, `COPY brand/ /brand/`, `RUN node /brand/apply.mjs /build`
#      and a blank line, placed after the COPY patches/ line.

setup() {
  ROOT="$BATS_TEST_DIRNAME/../.."
  UPSTREAM="$ROOT/web/Dockerfile"
  OURS="$ROOT/docker/web.Dockerfile"
}

normalize() {
  # undo the web/ prefixes on COPY sources, drop the added layer lines
  sed -E \
    -e 's#^COPY web/package\.json web/pnpm-workspace\.yaml web/pnpm-lock\.yaml \./$#COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./#' \
    -e 's#^COPY web/packages/ packages/$#COPY packages/ packages/#' \
    -e 's#^COPY web/patches/ patches/$#COPY patches/ patches/#' \
    -e 's#^COPY web/docker/package\.json web/docker/inject\.js \./$#COPY docker/package.json docker/inject.js ./#' \
    -e '/^# Dablo brand layer: /d' \
    -e '/^COPY brand\/ \/brand\/$/d' \
    -e '/^RUN node \/brand\/apply\.mjs \/build$/d' \
    "$1"
}

@test "web.Dockerfile equals upstream except the documented differences" {
  # the added layer leaves an extra blank line; squeeze blank runs on both sides
  run diff <(cat -s "$UPSTREAM") <(normalize "$OURS" | cat -s)
  [ "$status" -eq 0 ]
}
@test "brand layer sits after COPY patches/ and before pnpm install" {
  patches=$(grep -n '^COPY web/patches/' "$OURS" | cut -d: -f1)
  copy=$(grep -n '^COPY brand/ /brand/$' "$OURS" | cut -d: -f1)
  run_=$(grep -n '^RUN node /brand/apply.mjs /build$' "$OURS" | cut -d: -f1)
  install=$(grep -n '^RUN pnpm install' "$OURS" | cut -d: -f1)
  [ "$patches" -lt "$copy" ]
  [ "$copy" -lt "$run_" ]
  [ "$run_" -lt "$install" ]
}
@test "every COPY source from the context is under web/ or brand/" {
  ! grep -E '^COPY ' "$OURS" | grep -v -- '--from=' | grep -v -E '^COPY (web/|brand/)'
}
