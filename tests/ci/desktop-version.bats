@test "upstream 1.6.0 build 1 is 1.6.1" { run scripts/desktop/version.sh 1.6.0 1; [ "$status" -eq 0 ]; [ "$output" = "1.6.1" ]; }
@test "upstream 1.6.2 build 3 is 1.6.203" { run scripts/desktop/version.sh 1.6.2 3; [ "$output" = "1.6.203" ]; }
@test "a later upstream patch always sorts above every build of the earlier one" {
  [ "$(printf '%s\n' "$(scripts/desktop/version.sh 1.6.0 99)" "$(scripts/desktop/version.sh 1.6.1 1)" | sort -V | tail -1)" = "1.6.101" ]
}
@test "build 0, 100 and non-numbers are rejected" {
  for b in 0 100 x 1.5; do run scripts/desktop/version.sh 1.6.0 "$b"; [ "$status" -ne 0 ]; done
}
@test "a version that is not N.N.N is rejected" { run scripts/desktop/version.sh 1.6.0-rc1 1; [ "$status" -ne 0 ]; }
@test "a result at or below the installed 1.1.13 is rejected" { run scripts/desktop/version.sh 1.1.0 13; [ "$status" -ne 0 ]; }
@test "defaults read the tree and release.env and beat 1.1.13" {
  run scripts/desktop/version.sh; [ "$status" -eq 0 ]
  [ "$(printf '%s\n' 1.1.13 "$output" | sort -V | tail -1)" = "$output" ]; [ "$output" != "1.1.13" ]
}
