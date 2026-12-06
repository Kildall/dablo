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
@test "release: an existing tag or release stops the job before anything is uploaded" {
  steps() { yq -o=json -I=0 '.jobs.release.steps' $D; }
  guard=$(steps | jq '[.[] | (.run // "")] | map(test("gh release view") and test("git/ref/tags/") and test("exit 1") and test("DABLO_DESKTOP_BUILD")) | index(true)')
  upload=$(steps | jq '[.[] | (.uses // "")] | map(test("softprops/action-gh-release")) | index(true)')
  version=$(steps | jq '[.[] | (.id // "")] | index("version")')
  [ "$guard" != "null" ] && [ "$upload" != "null" ] && [ "$version" != "null" ]
  [ "$version" -lt "$guard" ]
  [ "$guard" -lt "$upload" ]
  # the guard looks at the tag the upload would use, and cannot be skipped
  [ "$(steps | jq -r ".[$guard].env.TAG")" = "$(steps | jq -r ".[$upload].with.tag_name")" ]
  [ "$(steps | jq -r ".[$guard] | has(\"if\") or has(\"continue-on-error\")")" = "false" ]
}
@test "release: tag comes from version.sh, not package.json" {
  run yq '.jobs.release' $D
  [[ "$output" == *scripts/desktop/version.sh* ]]
  [[ "$output" != *"jq -r .version desktop/package.json"* ]]
}
@test "release: artifacts are downloaded with pattern desktop-*" {
  [ "$(yq '.jobs.release.steps[] | select(.uses != null) | select(.uses | test("download-artifact")) | .with.pattern' $D)" = "desktop-*" ]
}

# The reusable build runs with its caller job's token: the job's own
# permissions if it has any, else the caller workflow's.
effective_build_contents() {
  yq '(.jobs[] | select(.uses == "./.github/workflows/desktop-build.yml") | .permissions.contents) // .permissions.contents // "default"' "$1"
}

@test "build: no contents write anywhere" {
  [ "$(yq '[.permissions.contents, .jobs[].permissions.contents] | map(select(. == "write")) | length' $X)" = "0" ]
}
@test "build: the reusable workflow itself is read-only" { [ "$(yq '.permissions.contents' $X)" = "read" ]; }
@test "build: called from the branch workflow, it gets contents read" {
  [ "$(effective_build_contents $B)" = "read" ]
}
@test "build: called from the release workflow, it gets contents read" {
  [ "$(effective_build_contents $D)" = "read" ]
}
@test "release: workflow-level contents is read" { [ "$(yq '.permissions.contents' $D)" = "read" ]; }
@test "release: only the release job has contents write, and no workflow grants write-all" {
  [ "$(yq -o=json -I=0 '[.jobs | to_entries[] | select(.value.permissions.contents == "write") | .key]' $D)" = '["release"]' ]
  [ "$(yq -o=json -I=0 '[.jobs | to_entries[] | select(.value.permissions.contents == "write") | .key]' $B)" = '[]' ]
  for f in $B $D $X; do
    [ "$(yq '[.permissions, .jobs[].permissions] | map(select(tag == "!!str")) | length' $f)" = "0" ]
  done
}
@test "release: never marked latest by the workflow" {
  [ "$(yq '.jobs.release.steps[] | select(.uses != null) | select(.uses | test("softprops/action-gh-release")) | .with.make_latest' $D)" = "false" ]
}
@test "checkouts do not leave the token in the work tree" {
  for f in $D $X; do
    [ "$(yq '[.jobs[].steps[]? | select(.uses != null) | select(.uses | test("actions/checkout"))] | length' $f)" != "0" ]
    [ "$(yq '[.jobs[].steps[]? | select(.uses != null) | select(.uses | test("actions/checkout")) | select(.with.persist-credentials != false)] | length' $f)" = "0" ]
  done
}
@test "third-party actions are pinned to a full commit SHA" {
  for f in $B $D $X; do
    run yq '.jobs[].steps[]? | select(.uses != null) | .uses | select(test("^(actions/|\./)") | not) | select(test("@[0-9a-f]{40}$") | not)' $f
    [ -z "$output" ]
  done
}
@test "e2e tooling is pinned: exact npm versions, a versioned fuses CLI" {
  run jq -r '(.dependencies // {}) + (.devDependencies // {}) | to_entries[] | select(.value | test("^[0-9]+\\.[0-9]+\\.[0-9]+$") | not) | .key' teststack/desktop-e2e/package.json
  [ "$status" -eq 0 ]; [ -z "$output" ]
  run grep -E 'npx( --yes)? @electron/fuses( |$)' $X
  [ "$status" -ne 0 ]
  grep -q -E 'npx --yes @electron/fuses@[0-9]+\.[0-9]+\.[0-9]+ ' $X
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
