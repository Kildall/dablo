# The server selector page (desktop/src/selector/index.html) and the data a
# removed server leaves behind.
setup() {
  P=desktop/src/selector/index.html
  csp() { grep -o 'http-equiv="Content-Security-Policy" content="[^"]*"' $P | sed -e 's/.*content="//' -e 's/"$//'; }
}

@test "selector: one CSP, default-src none, before any script or style" {
  [ "$(grep -c 'http-equiv="Content-Security-Policy"' $P)" = "1" ]
  [[ "$(csp)" == "default-src 'none';"* ]]
  meta=$(grep -n 'http-equiv="Content-Security-Policy"' $P | cut -d: -f1)
  first=$(grep -n -E '<(script|style|link)' $P | head -1 | cut -d: -f1)
  [ "$meta" -lt "$first" ]
}
@test "selector: scripts run by hash only (no unsafe-inline, unsafe-eval, hosts or schemes)" {
  src=$(csp | tr ';' '\n' | grep -E "^ *script-src ")
  [[ "$src" =~ ^\ *script-src\ \'sha256-[A-Za-z0-9+/=]+\'$ ]]
  run grep -E "unsafe-eval|script-src[^;]*unsafe-inline" <<<"$(csp)"
  [ "$status" -ne 0 ]
}
@test "selector: the CSP hash is the hash of the page's script" {
  [ "$(grep -c '<script' $P)" = "1" ]
  want=$(python3 - "$P" <<'PY'
import base64, hashlib, re, sys
html = open(sys.argv[1], encoding="utf-8", newline="").read().replace("\r\n", "\n")
script = re.search(r"<script>(.*?)</script>", html, re.S).group(1)
print("sha256-" + base64.b64encode(hashlib.sha256(script.encode("utf-8")).digest()).decode())
PY
)
  echo "the script's hash is: $want"
  [[ "$(csp)" == *"script-src '$want'"* ]]
}
@test "selector: no inline event handlers or javascript: URLs (the CSP would block them)" {
  run grep -n -i -E '<[^>]+ on[a-z]+ *=|javascript:' $P
  [ "$status" -ne 0 ]
}
@test "selector: loads nothing from outside (no src/href to a URL, no @import, no url())" {
  run grep -n -i -E '(src|href) *= *"|@import|url\(' $P
  [ "$status" -ne 0 ]
}
@test "selector: no \"Logged in\" badge (nothing ever sets hasSession)" {
  run grep -n -E 'Logged in|session-indicator|entry\.hasSession' $P
  [ "$status" -ne 0 ]
}
@test "removing a server clears its storage, HTTP cache and auth cache" {
  f=desktop/src/native/servers.ts
  body=$(sed -n '/clearServerData:/,/^    },/p' $f)
  [[ "$body" == *".clearStorageData()"* ]]
  [[ "$body" == *".clearCache()"* ]]
  [[ "$body" == *".clearAuthCache()"* ]]
}
