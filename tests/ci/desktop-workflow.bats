setup() {
  W=.github/workflows
  B=$W/desktop-branch.yml; D=$W/desktop.yml; X=$W/desktop-build.yml
}

@test "branch: contents is read" { [ "$(yq '.permissions.contents' $B)" = "read" ]; }
@test "branch: push branches are upstream-refresh and refresh/**" {
  [ "$(yq -o=json -I=0 '.on.push.branches' $B)" = '["upstream-refresh","refresh/**"]' ]
}
@test "branch: no job releases" {
  [ "$(yq '[.jobs[].steps[]? | select(.uses != null) | select(.uses | test("softprops/action-gh-release"))] | length' $B)" = "0" ]
}
@test "build (run by the branch workflow): no release step, no gh release, no release job" {
  [ "$(yq '[.jobs[].steps[]? | select(.uses != null) | select(.uses | test("action-gh-release"))] | length' $X)" = "0" ]
  [ "$(yq '[.jobs[].steps[]? | select(.run != null) | select(.run | test("gh +release"))] | length' $X)" = "0" ]
  [ "$(yq '.jobs | has("release")' $X)" = "false" ]
}
@test "branch: calls the reusable build workflow" {
  [ "$(yq '[.jobs[] | select(.uses == "./.github/workflows/desktop-build.yml")] | length' $B)" = "1" ]
}

@test "release: push branches are exactly main" { [ "$(yq -o=json -I=0 '.on.push.branches' $D)" = '["main"]' ]; }
@test "release: job is guarded to main" { run yq '.jobs.release.if' $D; [[ "$output" == *refs/heads/main* ]]; }
@test "release: needs the build job" {
  b=$(yq '.jobs.release.needs' $D); [ -n "$b" ]; [ "$(yq ".jobs | has(\"$b\")" $D)" = "true" ]
}
@test "release: is a draft" { [ "$(yq '.jobs.release.steps[] | select(.uses != null) | select(.uses | test("softprops/action-gh-release")) | .with.draft' $D)" = "true" ]; }
@test "release: tag comes from version.sh, not package.json" {
  run yq '.jobs.release' $D
  [[ "$output" == *scripts/desktop/version.sh* ]]
  [[ "$output" != *"jq -r .version desktop/package.json"* ]]
}
@test "release: artifacts are downloaded with pattern desktop-*" {
  [ "$(yq '.jobs.release.steps[] | select(.uses != null) | select(.uses | test("download-artifact")) | .with.pattern' $D)" = "desktop-*" ]
}

@test "build: no contents write anywhere" {
  [ "$(yq '[.permissions.contents, .jobs[].permissions.contents] | map(select(. == "write")) | length' $X)" = "0" ]
}
@test "build: shipped make steps do not set DABLO_E2E" {
  [ "$(yq '[.jobs[].steps[]? | select(.run != null) | select(.run | test("pnpm run make")) | select(.env.DABLO_E2E != null)] | length' $X)" = "0" ]
}
@test "build: DABLO_E2E is not set at workflow or job level" {
  [ "$(yq '.env.DABLO_E2E // "unset"' $X)" = "unset" ]
  [ "$(yq '[.jobs[].env.DABLO_E2E | select(. != null)] | length' $X)" = "0" ]
}
@test "build: checkout never sets submodules" {
  [ "$(yq '[.jobs[].steps[]? | select(.uses != null) | select(.uses | test("actions/checkout")) | select(.with.submodules != null)] | length' $X)" = "0" ]
}
