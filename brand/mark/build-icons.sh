#!/usr/bin/env bash
# Regenerate Dablo's web and desktop brand files from the SVGs in brand/mark/.
#   brand/mark/build-icons.sh [all|wordmark|icons|desktop|previews]    (default: all)
# wordmark: brand/mark/wordmark.svg from IBM Plex Sans Bold (wordmark.py; the font
#           is downloaded and checked against FONT_SHA256, never kept)
# icons:    the six files of web/packages/client/assets/web/ (icon.ico,
#           android-chrome-192x192.png, android-chrome-512x512.png,
#           masking-512x512.png, monochrome.svg, wordmark.svg)
# desktop:  the desktop app's icons in desktop/assets/desktop/ (icon.svg, icon.png,
#           icon@2x.png, icon@3x.png, iconTemplate.png, icon.ico, icon.icns,
#           hicolor/16x16.png .. 512x512.png; badges/ is left alone) and their
#           contact sheet desktop-icons.png in final-mark/ (below)
# previews: the owner's PNGs in docs/superpowers/specs/2026-12-07-dablo-rebrand-assets/final-mark/
# The Mac has no image tools: brand/mark/ is rsynced to the Pi, a throwaway
# alpine:3.22 container (--rm, default bridge, no published ports) runs this
# same script with --inside, and the outputs are rsynced back.
# shellcheck disable=SC2029  # expanding variables on the client side is intended
set -euo pipefail

PI=dietpi@10.0.10.4
REMOTE_ROOT=/home/dietpi/dablo-markbuild
IMAGE=alpine:3.22
PACKAGES="bash rsvg-convert imagemagick py3-fonttools harfbuzz-utils curl font-dejavu"

# IBM Plex Sans Bold, version 3.006, from IBM's own npm package (SIL OFL 1.1)
FONT_URL=https://cdn.jsdelivr.net/npm/@ibm/plex-sans@2.0.0/fonts/complete/woff/IBMPlexSans-Bold.woff
FONT_SHA256=4451f704544861bb0f329e05f35866b9fc1e209abc0115dd538b916977af0f1c

TILE='#8a25ea'
DARK='#1c1b22'
LIGHT='#f3f1f8'
INK_LIGHT='#1a1a1a' # lettering on the light background, as on the approved page
LABEL_FONT=/usr/share/fonts/dejavu/DejaVuSans.ttf

usage() {
  echo "usage: $0 [all|wordmark|icons|desktop|previews]" >&2
  exit 2
}

# ---------------------------------------------------------------- in the container

# PNGs without timestamps, so a rerun with the same inputs gives the same bytes
png() { magick "${@:1:$#-1}" -strip -define png:exclude-chunk=date,time "${!#}"; }

# render <svg> <width> <height> <out.png> [colour for currentColor]
render() {
  local svg=$1
  if [ $# -ge 5 ]; then
    sed "s/currentColor/$5/g" "$1" >/tmp/coloured.svg
    svg=/tmp/coloured.svg
  fi
  rsvg-convert -w "$2" -h "$3" "$svg" -o "$4"
}

build_wordmark() {
  curl -fsSL "$FONT_URL" -o /tmp/plex-bold.woff
  echo "$FONT_SHA256  /tmp/plex-bold.woff" | sha256sum -c - >/dev/null
  python3 /w/mark/wordmark.py /tmp/plex-bold.woff /w/mark/wordmark.svg
}

build_icons() {
  local out=/w/out/web size
  mkdir -p "$out" /tmp/ico
  render /w/mark/mark.svg 192 192 "$out/android-chrome-192x192.png"
  render /w/mark/mark.svg 512 512 "$out/android-chrome-512x512.png"
  # maskable: full-bleed tile, the d·b at 80% so it sits in the safe zone like on the tile
  {
    echo "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 512 512\"><rect width=\"512\" height=\"512\" fill=\"$TILE\"/>"
    echo '<g fill="#fff" transform="translate(51.2 51.2) scale(0.8)">'
    grep -E '^ *<(path|rect) ' /w/mark/mark-mono.svg
    echo '</g></svg>'
  } >/tmp/maskable.svg
  render /tmp/maskable.svg 512 512 "$out/masking-512x512.png"
  cp /w/mark/mark-mono.svg "$out/monochrome.svg"
  cp /w/mark/wordmark.svg "$out/wordmark.svg"
  # favicon: the 16 px frame comes from the pixel-grid drawing, the rest from mark.svg
  render /w/mark/mark-16.svg 16 16 /tmp/ico/16.png
  for size in 32 48 64 128 256; do
    render /w/mark/mark.svg "$size" "$size" "/tmp/ico/$size.png"
  done
  pack_ico "$out/icon.ico" /tmp/ico/{16,32,48,64,128,256}.png
}

# pack_ico <out.ico> <png>...: an ICO whose frames are the PNGs as they are
# (ImageMagick here stores every frame, even 256 px, as an uncompressed bitmap)
pack_ico() {
  python3 - "$@" <<'PY'
import struct, sys
out, pngs = sys.argv[1], [open(p, "rb").read() for p in sys.argv[2:]]
head = struct.pack("<HHH", 0, 1, len(pngs))
offset = len(head) + 16 * len(pngs)
entries = b""
for png in pngs:
    width, height = struct.unpack(">II", png[16:24])
    entries += struct.pack("<BBBBHHII", width % 256, height % 256, 0, 0, 1, 32, len(png), offset)
    offset += len(png)
with open(out, "wb") as ico:
    ico.write(head + entries + b"".join(pngs))
PY
}

# pack_icns <out.icns> <type>=<png>...: an ICNS whose entries are the PNGs as they
# are (macOS reads PNG data in every type used here)
pack_icns() {
  python3 - "$@" <<'PY2'
import struct, sys
out, entries = sys.argv[1], [a.split("=", 1) for a in sys.argv[2:]]
body = b""
for kind, path in entries:
    png = open(path, "rb").read()
    body += kind.encode() + struct.pack(">I", 8 + len(png)) + png
with open(out, "wb") as icns:
    icns.write(b"icns" + struct.pack(">I", 8 + len(body)) + body)
PY2
}

# Desktop icons. Windows and Linux show the tile as it is (full bleed, like the
# web icons); macOS draws no shape of its own, so its icon is the tile on
# Apple's 1024 grid (824 px, 100 px margin) to sit with the other Dock icons.
# The macOS tray takes a template image: the d·b alone, black on transparent,
# cropped to a 384 square around the letters (tray.ts scales it to 20 px).
build_desktop_icons() {
  local out=/w/out/desktop t=/tmp/desk size
  mkdir -p "$out/hicolor" "$t"
  cp /w/mark/mark.svg "$out/icon.svg"
  render /w/mark/mark.svg 192 192 "$out/icon.png"
  render /w/mark/mark.svg 256 256 "$out/icon@2x.png"
  render /w/mark/mark.svg 512 512 "$out/icon@3x.png"
  sed 's/viewBox="0 0 512 512"/viewBox="64 60 384 384"/' /w/mark/mark-mono.svg >"$t/template.svg"
  render "$t/template.svg" 192 192 "$out/iconTemplate.png" '#000000'
  render /w/mark/mark-16.svg 16 16 "$out/hicolor/16x16.png"
  for size in 32 64 128 256 512; do
    render /w/mark/mark.svg "$size" "$size" "$out/hicolor/${size}x${size}.png"
  done
  # Windows: the 16 px frame from the pixel-grid drawing, as in the favicon
  render /w/mark/mark-16.svg 16 16 "$t/ico16.png"
  for size in 24 32 48 64 128 256; do
    render /w/mark/mark.svg "$size" "$size" "$t/ico$size.png"
  done
  pack_ico "$out/icon.ico" "$t"/ico{16,24,32,48,64,128,256}.png
  {
    echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><g transform="translate(100 100) scale(1.609375)">'
    grep -E '^ *<(rect|g|path|/g)[ >]' /w/mark/mark.svg
    echo '</g></svg>'
  } >"$t/mac.svg"
  for size in 16 32 64 128 256 512 1024; do
    render "$t/mac.svg" "$size" "$size" "$t/mac$size.png"
  done
  # 16 and 32 px as PNG (icp4, icp5), the rest as iconutil writes them
  pack_icns "$out/icon.icns" icp4="$t/mac16.png" icp5="$t/mac32.png" \
    ic07="$t/mac128.png" ic08="$t/mac256.png" ic09="$t/mac512.png" ic10="$t/mac1024.png" \
    ic11="$t/mac32.png" ic12="$t/mac64.png" ic13="$t/mac256.png" ic14="$t/mac512.png"
}

# The desktop contact sheet: every generated size at actual size on the dark and
# the light background, the small frames enlarged, the tray icons as each OS
# shows them (macOS tints the template: black on a light menu bar, white on a dark one)
build_desktop_preview() {
  local out=/w/out/previews d=/w/out/desktop t=/tmp/desk name bg ink tray
  mkdir -p "$out" "$t"
  zoom "$d/hicolor/16x16.png" 800% "$t/z16.png"
  zoom "$t/ico24.png" 500% "$t/z24.png"
  magick "$t/mac1024.png" -resize 256x256 "$t/mac256r.png"
  for name in dark light; do
    if [ $name = dark ]; then bg=$DARK ink='#c9c6d4' tray='#ffffff'; else bg=$LIGHT ink='#55515f' tray='#000000'; fi
    magick "$d/iconTemplate.png" -resize 20x20 -fill "$tray" -colorize 100 "$t/tray20-$name.png"
    magick "$d/iconTemplate.png" -resize 64x64 -fill "$tray" -colorize 100 "$t/tray64-$name.png"
    sheet "$bg" "$ink" "$t/desk-$name.png" 1240 600 \
      "$d/hicolor/512x512.png" 24 24 -l "Linux hicolor 512 px" 24 572 \
      "$t/mac256r.png" 560 24 -l "macOS icns: 1024 frame at 256 (Apple grid)" 560 304 \
      "$d/icon.png" 840 24 -l "icon.png 192 (window; Windows/Linux tray)" 840 240 \
      "$t/tray20-$name.png" 1060 24 "$t/tray64-$name.png" 1100 24 -l "macOS tray, 20 and 64" 1060 112 \
      "$d/hicolor/128x128.png" 560 330 "$d/hicolor/64x64.png" 700 330 \
      "$d/hicolor/32x32.png" 776 330 "$d/hicolor/16x16.png" 820 330 \
      -l "hicolor 128, 64, 32, 16" 560 480 \
      "$t/ico48.png" 880 330 "$t/ico32.png" 940 330 "$t/ico24.png" 984 330 "$t/ico16.png" 1020 330 \
      -l "Windows ico 48, 32, 24, 16" 880 400 \
      "$t/z16.png" 880 430 -l "16 px frame, 8x" 880 580 \
      "$t/z24.png" 1030 430 -l "24 px frame, 5x" 1030 580
  done
  png "$t/desk-dark.png" "$t/desk-light.png" -append "$out/desktop-icons.png"
}

# sheet <bg> <label colour> <out.png> <width> <height> [<png> <x> <y>]... [-l <text> <x> <y>]...
sheet() {
  local bg=$1 ink=$2 out=$3 w=$4 h=$5 args=()
  shift 5
  while [ $# -gt 0 ]; do
    if [ "$1" = -l ]; then
      args+=(-font "$LABEL_FONT" -pointsize 13 -fill "$ink" -annotate "+$3+$4" "$2")
      shift 4
    else
      args+=("$1" -geometry "+$2+$3" -composite)
      shift 3
    fi
  done
  png -size "${w}x${h}" "xc:$bg" "${args[@]}" "$out"
}

zoom() { magick "$1" -filter point -resize "$2" "$3"; }

build_previews() {
  local out=/w/out/previews t=/tmp/pv bg ink label name size wm_ratio wm_w wm_h
  mkdir -p "$out" "$t"
  render /w/mark/mark-16.svg 16 16 "$t/m16.png"
  for size in 32 56 64 512; do render /w/mark/mark.svg "$size" "$size" "$t/m$size.png"; done
  zoom "$t/m16.png" 1000% "$t/z16.png"
  zoom "$t/m32.png" 500% "$t/z32.png"

  # the mark at 512, 64, 32 and 16 px, then the 16 and 32 px favicon frames enlarged
  for name in dark light; do
    if [ $name = dark ]; then bg=$DARK ink='#c9c6d4'; else bg=$LIGHT ink='#55515f'; fi
    sheet "$bg" "$ink" "$out/mark-$name.png" 1240 600 \
      "$t/m512.png" 24 24 "$t/m64.png" 560 24 "$t/m32.png" 648 24 "$t/m16.png" 704 24 \
      "$t/z16.png" 560 150 "$t/z32.png" 760 150 \
      -l "512 px" 24 572 -l "64, 32 and 16 px, actual size" 560 112 \
      -l "16 px favicon frame, 10x" 560 330 -l "32 px favicon frame, 5x" 760 330
  done

  # wordmark at the client's sizes: home 160 px wide, login 132 px wide,
  # title bar 18 px tall; and the approved lock-up (56 px tile, 40 px lettering)
  wm_ratio=$(sed -n 's/.*viewBox="0 0 \([0-9.]*\) \([0-9.]*\)".*/\1 \2/p' /w/mark/wordmark.svg)
  read -r wm_w wm_h <<<"$wm_ratio"
  local h18w lock_w lock_h
  h18w=$(awk -v w="$wm_w" -v h="$wm_h" 'BEGIN { printf "%d", w * 18 / h + 0.5 }')
  lock_h=$(awk -v h="$wm_h" 'BEGIN { printf "%d", h * 40 / 1000 + 0.5 }')
  lock_w=$(awk -v w="$wm_w" 'BEGIN { printf "%d", w * 40 / 1000 + 0.5 }')
  for name in dark light; do
    if [ $name = dark ]; then bg=$DARK ink='#ffffff' label='#c9c6d4'; else bg=$LIGHT ink=$INK_LIGHT label='#55515f'; fi
    render /w/mark/wordmark.svg 640 "$(awk -v w="$wm_w" -v h="$wm_h" 'BEGIN { printf "%d", h * 640 / w + 0.5 }')" "$t/w640.png" "$ink"
    render /w/mark/wordmark.svg 160 "$(awk -v w="$wm_w" -v h="$wm_h" 'BEGIN { printf "%d", h * 160 / w + 0.5 }')" "$t/w160.png" "$ink"
    render /w/mark/wordmark.svg 132 "$(awk -v w="$wm_w" -v h="$wm_h" 'BEGIN { printf "%d", h * 132 / w + 0.5 }')" "$t/w132.png" "$ink"
    render /w/mark/wordmark.svg "$h18w" 18 "$t/w18.png" "$ink"
    render /w/mark/wordmark.svg "$lock_w" "$lock_h" "$t/wlock.png" "$ink"
    sheet "$bg" "$label" "$out/wordmark-$name.png" 1000 420 \
      "$t/w640.png" 24 24 \
      "$t/w160.png" 700 24 "$t/w132.png" 700 120 "$t/w18.png" 700 210 \
      "$t/m56.png" 24 300 "$t/wlock.png" 94 $((300 + 28 - lock_h / 2 - 2)) \
      -l "640 px wide" 24 270 -l "home, 160 px wide" 700 100 -l "login, 132 px wide" 700 190 \
      -l "title bar, 18 px tall" 700 250 -l "mark with lettering, as approved" 24 395
  done

  # maskable icon as a circle launcher shows it (the 80% safe zone outlined), and the
  # one-colour mark as a tray icon (22 px) and larger
  magick /w/out/web/masking-512x512.png -resize 256x256 "$t/mask.png"
  magick "$t/mask.png" \( -size 256x256 xc:black -fill white -draw "circle 128,128 128,26" \) \
    -alpha off -compose copy-opacity -composite "$t/mask-circle.png"
  magick "$t/mask.png" -fill none -stroke '#ffffff80' -draw "circle 128,128 128,25.6" "$t/mask-zone.png"
  render /w/mark/mark-mono.svg 22 22 "$t/tray22.png" '#ffffff'
  render /w/mark/mark-mono.svg 64 64 "$t/tray64.png" '#ffffff'
  sheet '#2b2b2e' '#c9c6d4' "$out/maskable-and-tray.png" 760 330 \
    "$t/mask-zone.png" 24 24 "$t/mask-circle.png" 300 24 "$t/tray22.png" 590 24 "$t/tray64.png" 630 24 \
    -l "maskable, safe zone outlined" 24 305 -l "maskable in a circle" 300 305 \
    -l "one colour, 22 and 64 px" 590 120
}

inside() {
  local cmd=$1
  rm -rf /w/out
  mkdir -p /w/out
  case "$cmd" in
    wordmark) build_wordmark ;;
    icons) build_icons ;;
    desktop) build_desktop_icons && build_desktop_preview ;;
    previews) build_icons && build_previews ;;
    all) build_wordmark && build_icons && build_previews && build_desktop_icons && build_desktop_preview ;;
  esac
  chown -R "$HOST_IDS" /w
}

# ---------------------------------------------------------------- on the Mac

if [ "${1:-}" = --inside ]; then
  inside "$2"
  exit 0
fi

[ $# -le 1 ] || usage
cmd=${1:-all}
case "$cmd" in all | wordmark | icons | desktop | previews) ;; *) usage ;; esac

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
WEB_ASSETS=$ROOT/web/packages/client/assets/web
DESKTOP_ASSETS=$ROOT/desktop/assets/desktop
PREVIEWS=$ROOT/docs/superpowers/specs/2026-12-07-dablo-rebrand-assets/final-mark
name=dablo-mark-$$

ssh "$PI" "mkdir -p $REMOTE_ROOT/mark"
rsync -a --delete "$ROOT/brand/mark/" "$PI:$REMOTE_ROOT/mark/"

cleanup() { ssh "$PI" "docker rm -f $name >/dev/null 2>&1 || true"; }
trap cleanup EXIT

ssh "$PI" "docker run --rm --name $name -v $REMOTE_ROOT:/w -e HOST_IDS=\$(id -u):\$(id -g) $IMAGE \
  sh -c 'apk add -q $PACKAGES >/dev/null && bash /w/mark/build-icons.sh --inside $cmd'"

case "$cmd" in
  wordmark | all) rsync -a "$PI:$REMOTE_ROOT/mark/wordmark.svg" "$ROOT/brand/mark/wordmark.svg" ;;
esac
case "$cmd" in
  icons | all) rsync -a "$PI:$REMOTE_ROOT/out/web/" "$WEB_ASSETS/" ;;
esac
case "$cmd" in
  desktop | all) rsync -a "$PI:$REMOTE_ROOT/out/desktop/" "$DESKTOP_ASSETS/" ;;
esac
case "$cmd" in
  desktop | previews | all)
    mkdir -p "$PREVIEWS"
    rsync -a "$PI:$REMOTE_ROOT/out/previews/" "$PREVIEWS/"
    ;;
esac
