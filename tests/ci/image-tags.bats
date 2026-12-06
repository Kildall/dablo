@test "main publishes latest and sha" {
  run scripts/ci/image-tags.sh refs/heads/main abc123
  [ "$status" -eq 0 ]
  [ "${lines[0]}" = "sha-abc123" ]
  [ "${lines[1]}" = "latest" ]
  [ "${#lines[@]}" -eq 2 ]
}
@test "upstream-refresh publishes refresh and sha, never latest" {
  run scripts/ci/image-tags.sh refs/heads/upstream-refresh abc123
  [ "${lines[0]}" = "sha-abc123" ]
  [ "${lines[1]}" = "refresh" ]
  [[ "$output" != *latest* ]]
}
@test "any other branch publishes sha only" {
  run scripts/ci/image-tags.sh refs/heads/feature/x abc123
  [ "$output" = "sha-abc123" ]
}
@test "a tag ref publishes sha only" {
  run scripts/ci/image-tags.sh refs/tags/v1.6.0 abc123
  [ "$output" = "sha-abc123" ]
}
@test "missing arguments fail" {
  run scripts/ci/image-tags.sh refs/heads/main
  [ "$status" -ne 0 ]
}
