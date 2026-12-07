# The desktop app's identity: name "Dablo", author Kildall, executable `dablo`,
# application id ar.kildall.Dablo, link scheme dablo://, the mark as its icons,
# and Discord presence off (rebrand spec, "Desktop app").
setup() {
  D=desktop
  F=$D/forge.config.ts
  X=.github/workflows/desktop-build.yml
  ICONS=$D/assets/desktop
}

# run the Python snippet on stdin with the given arguments
py() { python3 - "$@"; }

@test "package.json: name dablo, productName Dablo, author Kildall" {
  [ "$(jq -r .name $D/package.json)" = "dablo" ]
  [ "$(jq -r .productName $D/package.json)" = "Dablo" ]
  [ "$(jq -r '.author.name // .author' $D/package.json)" = "Kildall" ]
  [ "$(jq -r '.author.email // empty' $D/package.json)" = "" ]
}
@test "package.json: the flatpak scripts use the new application id" {
  [[ "$(jq -r '.scripts["install:flatpak"]' $D/package.json)" == *"ar.kildall.Dablo_stable_"* ]]
  [ "$(jq -r '.scripts["run:flatpak"]' $D/package.json)" = "flatpak run --log-session-bus ar.kildall.Dablo" ]
}

@test "forge: name Dablo, author Kildall, executable dablo" {
  grep -q '^  author: "Kildall",$' $F
  grep -q '^  name: "Dablo",$' $F
  grep -q '^  execName: "dablo",$' $F
  # upstream's copyright notice stays exactly as it is (rebrand spec)
  run bash -c "grep -E 'Revolt|Stoat|stoat' $F | grep -v -x -F '    copyright: \"Copyright (C) 2025 Revolt Platforms LTD\",'"
  echo "$output"
  [ -z "$output" ]
  grep -q -x -F '    copyright: "Copyright (C) 2025 Revolt Platforms LTD",' $F
}
@test "forge: link scheme dablo on every platform" {
  grep -q 'protocols: \[{ name: STRINGS.name, schemes: \["dablo"\] }\]' $F
  grep -q 'mimeType: \["x-scheme-handler/dablo"\]' $F
  grep -q '^export const PROTOCOL = "dablo";$' $D/src/native/deepLink.ts
}
@test "forge: flatpak id is ar.kildall.Dablo" { grep -q 'id: "ar.kildall.Dablo",' $F; }
@test "forge: the Squirrel iconUrl is the icon in Kildall/dablo" {
  grep -A1 'iconUrl:' $F | grep -q '^ *"https://raw.githubusercontent.com/Kildall/dablo/main/desktop/assets/desktop/icon.ico",$'
  [ "$(grep -c 'iconUrl' $F)" = "1" ]
}

@test "main: Linux desktop name and Windows app id are ar.kildall.Dablo" {
  grep -q 'app.setDesktopName("ar.kildall.Dablo");' $D/src/main.ts
  grep -q 'app.setAppUserModelId("ar.kildall.Dablo");' $D/src/main.ts
}
@test "the login item, tray and switch-server hint say Dablo" {
  grep -q '^  name: "Dablo",$' $D/src/native/autoLaunch.ts
  grep -q 'tray.setToolTip("Dablo");' $D/src/native/tray.ts
  grep -q '{ label: "Dablo", type: "normal", enabled: false },' $D/src/native/tray.ts
  grep -q 'title: "Dablo",' $D/src/native/servers.ts
}
@test "selector page: title and heading say Dablo" {
  P=$D/src/selector/index.html
  grep -q '<title>Dablo — Server Selector</title>' $P
  grep -q '<h1>Dablo</h1>' $P
  grep -q '"Not a valid Dablo server at this address."' $P
}

@test "Discord presence never starts and shows nothing of Stoat's" {
  f=$D/src/native/discordRpc.ts
  run grep -n -E 'discord-rpc|login\(|setActivity|clientId|stoat' $f
  echo "$output"
  [ "$status" -ne 0 ]
  grep -q '^export async function initDiscordRpc() {}$' $f
  grep -q '^export async function destroyDiscordRpc() {}$' $f
}

@test "the .desktop and metainfo files are ar.kildall.Dablo's" {
  [ ! -e $D/chat.stoat.StoatDesktop.desktop ]
  [ ! -e $D/chat.stoat.StoatDesktop.metainfo.xml ]
  e=$D/ar.kildall.Dablo.desktop
  grep -qx 'Name=Dablo' $e
  grep -qx 'Exec=dablo %U' $e
  grep -qx 'Icon=ar.kildall.Dablo' $e
  grep -qx 'StartupWMClass=dablo' $e
  grep -qx 'MimeType=x-scheme-handler/dablo;' $e
  m=$D/ar.kildall.Dablo.metainfo.xml
  [ "$(yq -p xml '.component.id' $m)" = "ar.kildall.Dablo" ]
  [ "$(yq -p xml '.component.launchable."+content"' $m)" = "ar.kildall.Dablo.desktop" ]
  [ "$(yq -p xml '.component.name' $m)" = "Dablo" ]
  [ "$(yq -p xml '.component.developer.name' $m)" = "Kildall" ]
  [ "$(yq -p xml '.component.icon."+content"' $m)" = "ar.kildall.Dablo" ]
}

# What a user can see: the app's code, its pages, the packaging config and the
# Linux metadata. Lines that stay are identifiers, each with its reason.
@test "no Stoat, Revolt or Stoat-run site in what the desktop app shows" {
  allowed='^src/constants\.ts:[0-9]+:export const (sink|source)Name = "stoat-virtual-(sink|source)";$
^src/native/serverManager\.ts:[0-9]+:  revolt: string;$
^src/native/serverManager\.ts:[0-9]+:/\*\* Whether a JSON body is a Revolt/Stoat server.s configuration\. \*/$
^src/native/serverManager\.ts:[0-9]+:    typeof data\.revolt === "string" &&$
^src/native/serverManager\.ts:[0-9]+:    data\.revolt\.length > 0 &&$
^src/native/serverManager\.ts:[0-9]+:      serverVersion: data\.revolt,$
^src/servers\.d\.ts:[0-9]+:  /\*\* App URL from RevoltConfig\.app or baseUrl \*/$
^src/native/badges\.ts:[0-9]+: *// Shipped into the asar under \.vite/build/badges by the stoat:copy-badges plugin$
^package\.json:[0-9]+:  "repository": "stoatchat/desktop",$
^forge\.config\.ts:[0-9]+:    copyright: "Copyright \(C\) 2025 Revolt Platforms LTD",$'
  run bash -c "cd $D && grep -n -i -E 'stoat|revolt' \
    \$(git ls-files src forge.config.ts package.json index.html 'ar.kildall.Dablo.*' | grep -v -E '\.test\.ts$') \
    | grep -v -E -f <(printf '%s\n' \"\$1\")" _ "$allowed"
  echo "$output"
  [ -z "$output" ]
}

@test "build workflow: packaged paths are Dablo-<platform>/dablo" {
  [ "$(yq '[.jobs.build.strategy.matrix.include[].exe]' -o=json -I=0 $X)" = \
    '["desktop/out/Dablo-linux-x64/dablo","desktop/out/Dablo-linux-arm64/dablo","desktop/out/Dablo-darwin-arm64/Dablo.app/Contents/MacOS/dablo","desktop/out/Dablo-win32-x64/dablo.exe"]' ]
  [ "$(yq '[.jobs.build.strategy.matrix.include[] | select(.fuse-app) | .fuse-app]' -o=json -I=0 $X)" = \
    '["desktop/out/Dablo-linux-x64/dablo","desktop/out/Dablo-darwin-arm64/Dablo.app","desktop/out/Dablo-win32-x64/dablo.exe"]' ]
  run grep -n -i stoat $X
  echo "$output"
  [ "$status" -ne 0 ]
}
@test "pi-e2e.sh runs the dablo executable" {
  run grep -n -i stoat scripts/desktop/pi-e2e.sh
  echo "$output"
  [ "$status" -ne 0 ]
  grep -q 'DESKTOP_APP=/dwork/app/dablo ' scripts/desktop/pi-e2e.sh
}

@test "icons: icon.svg is the mark" { cmp -s brand/mark/mark.svg $ICONS/icon.svg; }
@test "icons: PNGs have the sizes the code and forge expect" {
  run py "$ICONS" <<'PY'
import struct, sys, os
root = sys.argv[1]
want = {"icon.png": 192, "icon@2x.png": 256, "icon@3x.png": 512, "iconTemplate.png": 192}
want.update({f"hicolor/{n}x{n}.png": n for n in (16, 32, 64, 128, 256, 512)})
for name, size in want.items():
    data = open(os.path.join(root, name), "rb").read(24)
    assert data[:8] == b"\x89PNG\r\n\x1a\n", name
    w, h = struct.unpack(">II", data[16:24])
    assert (w, h) == (size, size), f"{name}: {w}x{h}, want {size}"
print("ok")
PY
  echo "$output"
  [ "$output" = "ok" ]
}
@test "icons: icon.ico holds 16 to 256 px frames" {
  run py "$ICONS/icon.ico" <<'PY'
import struct, sys
data = open(sys.argv[1], "rb").read()
_, kind, count = struct.unpack("<HHH", data[:6])
assert kind == 1
sizes = []
for i in range(count):
    w, h, _, _, _, _, length, offset = struct.unpack("<BBBBHHII", data[6 + 16 * i:22 + 16 * i])
    assert data[offset:offset + 8] == b"\x89PNG\r\n\x1a\n"
    sizes.append(w or 256)
print(" ".join(map(str, sorted(sizes))))
PY
  echo "$output"
  [ "$output" = "16 24 32 48 64 128 256" ]
}
@test "icons: icon.icns holds 16 to 1024 px frames" {
  run py "$ICONS/icon.icns" <<'PY'
import struct, sys
data = open(sys.argv[1], "rb").read()
assert data[:4] == b"icns" and struct.unpack(">I", data[4:8])[0] == len(data)
pos, kinds = 8, []
while pos < len(data):
    kind, length = data[pos:pos + 4].decode(), struct.unpack(">I", data[pos + 4:pos + 8])[0]
    assert data[pos + 8:pos + 16] == b"\x89PNG\r\n\x1a\n", kind
    kinds.append(kind)
    pos += length
assert pos == len(data)
print(" ".join(sorted(kinds)))
PY
  echo "$output"
  [ "$output" = "ic07 ic08 ic09 ic10 ic11 ic12 ic13 ic14 icp4 icp5" ]
}
