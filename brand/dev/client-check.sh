#!/bin/sh
# Runs inside the node:24-alpine container of `pi-brand.sh typecheck|lint|unit` (cwd = synced
# root holding brand/ and web/, mounted read-only). Applies the brand rules to a scratch
# copy of web/, then runs upstream CI's web checks on it (.github/workflows/checks.yml:
# `mise install:frozen`, `mise build:deps`, then `mise build:check` or `mise lint` +
# `mise format`, or `mise test:unit`; the commands are those of web/.mise/tasks).
set -eu
mode=${1:?usage: client-check.sh <typecheck|lint|unit>}
case "$mode" in typecheck | lint | unit) ;; *) echo "unknown mode: $mode" >&2; exit 2 ;; esac

rm -rf /tmp/w && cp -r web /tmp/w
node /w/brand/apply.mjs /tmp/w
cd /tmp/w
corepack enable
corepack prepare pnpm@11.3.0 --activate >/dev/null
pnpm install --frozen-lockfile >/tmp/install.log 2>&1 || { tail -30 /tmp/install.log; exit 1; }

if [ "$mode" != lint ]; then
  # build:deps, plus what `prepare` and `install:assets` generate (excluded from the sync)
  pnpm --filter solid-livekit-components build >/tmp/deps.log 2>&1 || { tail -30 /tmp/deps.log; exit 1; }
  pnpm --filter client exec lingui compile --typescript >>/tmp/deps.log 2>&1 || { tail -30 /tmp/deps.log; exit 1; }
  pnpm --filter client exec node scripts/copyAssets.mjs >>/tmp/deps.log 2>&1 || { tail -30 /tmp/deps.log; exit 1; }
  pnpm --filter client exec panda codegen >>/tmp/deps.log 2>&1 || { tail -30 /tmp/deps.log; exit 1; }
fi

if [ "$mode" = typecheck ]; then
  echo "== tsc --noEmit (mise build:check)"
  pnpm --filter client exec tsc --noEmit
  echo "typecheck passed"
elif [ "$mode" = unit ]; then
  echo "== vitest (mise test:unit)"
  pnpm --filter client run test:unit
  echo "unit tests passed"
else
  echo "== eslint (mise lint)"
  pnpm exec eslint --ext .ts,.tsx packages/client
  echo "== prettier --check (mise format)"
  pnpm exec prettier --check 'packages/client/**/*.{ts,tsx,json}'
  echo "lint passed"
fi
