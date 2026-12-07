#!/bin/sh
# Runs inside the node:24-alpine container of `pi-brand.sh extract` (cwd = synced root
# holding brand/ and web/, mounted read-only). Compares `lingui extract` before and
# after the brand rules: the rename must not orphan translations.
set -eu
cp -r web /tmp/w
cd /tmp/w
corepack enable
corepack prepare pnpm@11.3.0 --activate >/dev/null
pnpm install --frozen-lockfile --ignore-scripts >/tmp/install.log 2>&1 || { tail -30 /tmp/install.log; exit 1; }
cd packages/client
CAT=components/i18n/catalogs
cp -r "$CAT" /tmp/cat-orig

echo "== extract BEFORE rules"
pnpm exec lingui extract >/tmp/before.txt 2>&1 || { tail -30 /tmp/before.txt; exit 1; }
cat /tmp/before.txt
rm -rf "$CAT" && cp -r /tmp/cat-orig "$CAT"

echo "== apply rules"
node /w/brand/apply.mjs /tmp/w
echo "== extract AFTER rules"
pnpm exec lingui extract >/tmp/after.txt 2>&1 || { tail -30 /tmp/after.txt; exit 1; }
cat /tmp/after.txt

echo "== counts"
echo "en msgid containing Stoat (active): $(grep -c '^msgid ".*Stoat' "$CAT/en/messages.po" || true)"
echo "en msgid containing Stoat (obsolete #~): $(grep -c '^#~ msgid ".*Stoat' "$CAT/en/messages.po" || true)"
echo "en msgid containing Dablo: $(grep -c '^msgid ".*Dablo' "$CAT/en/messages.po" || true)"
if diff /tmp/before.txt /tmp/after.txt >/dev/null; then
  echo "extract summary identical before/after"
else
  echo "extract summary DIFFERS:"; diff /tmp/before.txt /tmp/after.txt || true
fi
