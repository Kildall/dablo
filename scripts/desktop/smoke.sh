#!/usr/bin/env bash
# Smoke-test a packaged desktop build: start it with a DevTools port and wait
# for a page target whose URL matches a regex.
# Usage: smoke.sh <executable> <url-regex> [app args...]
# Works in macOS bash 3.2 and Git Bash on Windows.
set -u

if [ "$#" -lt 2 ]; then
  echo "usage: smoke.sh <executable> <url-regex> [app args...]" >&2
  exit 2
fi
exe=$1; regex=$2; shift 2

tmp=$(mktemp -d)
pid=""
windows=0
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) windows=1 ;; esac

# a free local port: random, then checked with a connect attempt
port=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  p=$((20000 + RANDOM % 20000))
  if ! (exec 3<>"/dev/tcp/127.0.0.1/$p") 2>/dev/null; then port=$p; break; fi
done
[ -n "$port" ] || { echo "no free port found" >&2; rm -rf "$tmp"; exit 2; }

tree_kill() {
  # $1 = pid; kill children first, then the pid itself
  local c
  for c in $(pgrep -P "$1" 2>/dev/null); do tree_kill "$c"; done
  kill -9 "$1" 2>/dev/null
}

cleanup() {
  if [ -n "$pid" ]; then
    if [ "$windows" = 1 ]; then
      winpid=$(cat "/proc/$pid/winpid" 2>/dev/null || echo "$pid")
      taskkill //F //T //PID "$winpid" >/dev/null 2>&1
    else
      tree_kill "$pid"
    fi
  fi
  sleep 1
  rm -rf "$tmp" 2>/dev/null
}
trap cleanup EXIT

udd=$tmp/user-data
if [ "$windows" = 1 ] && command -v cygpath >/dev/null 2>&1; then udd=$(cygpath -m "$udd"); fi

"$exe" "--remote-debugging-port=$port" "--user-data-dir=$udd" "$@" >"$tmp/app.log" 2>&1 &
pid=$!

seen=""
for _ in $(seq 1 60); do
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "SMOKE FAIL: app exited early"; tail -n 30 "$tmp/app.log"; exit 1
  fi
  list=$(curl -s --max-time 2 "http://127.0.0.1:$port/json/list" 2>/dev/null | tr -d '\r') || list=""
  if [ -n "$list" ]; then
    seen=$(printf '%s' "$list" | jq -r '.[] | "\(.type) \(.url)"' 2>/dev/null | tr -d '\r')
    # matched in bash, not jq: Git Bash rewrites regex-looking arguments passed to native exes
    while IFS=' ' read -r ttype turl; do
      if [ "$ttype" = page ] && [[ $turl =~ $regex ]]; then echo "SMOKE PASS $turl"; exit 0; fi
    done <<EOF2
$seen
EOF2
  fi
  sleep 1
done

echo "SMOKE FAIL: no page target matching $regex within 60 s; targets seen:"
printf '%s\n' "${seen:-<none>}"
tail -n 30 "$tmp/app.log"
exit 1
