#!/usr/bin/env bats
# The four whitelabel email templates (plain text; the server sends them when
# production is off) must not name Stoat, Revolt or stoat.chat, and must keep
# their placeholders.

T="$BATS_TEST_DIRNAME/../../server/crates/core/database/templates"

@test "whitelabel templates do not mention Stoat, Revolt or stoat.chat" {
  for n in verify reset deletion suspension; do
    run grep -i -E 'stoat|revolt' "$T/$n.whitelabel.txt"
    [ "$status" -eq 1 ]
  done
}

@test "verify, reset and deletion keep {{url}} and {{email}}" {
  for n in verify reset deletion; do
    grep -q '{{url}}' "$T/$n.whitelabel.txt"
    grep -q '{{email}}' "$T/$n.whitelabel.txt"
  done
}

@test "suspension keeps {{list}} and {{email}}" {
  grep -q '{{list}}' "$T/suspension.whitelabel.txt"
  grep -q '{{email}}' "$T/suspension.whitelabel.txt"
}
