# Dablo mark and lettering

The source of Dablo's mark (spec: `docs/superpowers/specs/2026-12-07-dablo-rebrand-design.md`,
"The mark"; approved sketch: `mark-sketch.svg` in that spec's assets folder).

| File | What |
|---|---|
| `mark.svg` | The mark: d·b in white on a `#8a25ea` tile, 512 viewBox, tile corner radius 23% (117.76). |
| `mark-mono.svg` | The d·b alone in `currentColor`, no tile, same coordinates as `mark.svg`. |
| `mark-16.svg` | The mark redrawn on the 16 px grid, used only for the 16×16 favicon frame. |
| `wordmark.svg` | "Dablo" in IBM Plex Sans Bold, tracking −0.02em, as outlines in `currentColor`. Generated: do not edit. |
| `wordmark.py` | Writes `wordmark.svg` from the font (fontTools for outlines, HarfBuzz `hb-shape` for positions). |
| `build-icons.sh` | Regenerates the wordmark, the web brand files, the desktop icons and the previews (below). |

## Geometry of `mark.svg`

Refined from the sketch, same idea and proportions:

- one stroke, 44, for stems and bowls; bowls are circles of radius 80 with a
  36 counter, as in the sketch;
- the gap between the stems is 44, equal to the stroke (the sketch's 36 closed
  up first at small sizes and looked tighter than the counters);
- stems x 190–234 and 278–322, y 120–378, corner radius 6; bowls centred at
  (154, 304) and (358, 304), so they reach 6 below the stems' foot (the usual
  overshoot of a round letter against a flat one);
- the d·b sits 8 above the tile's geometric centre: the bowls carry most of the
  weight low, and centring the bounding box made it look like it was sinking.

`mark-16.svg` puts every straight edge on a whole pixel: 2 px stems, a 2 px gap,
1 px bowls with 2×3 px counters. Scaled down, `mark.svg` turns the gap and the
counters into grey at 16 px; the redrawn frame keeps "db" readable in a tab.

## Building

The Mac has no image tools, so `build-icons.sh` runs on the Pi
(`dietpi@10.0.10.4`) in a throwaway `alpine:3.22` container (`--rm`, no
published ports) with `rsvg-convert`, ImageMagick, `py3-fonttools` and
`harfbuzz-utils` from Alpine's packages (built with rsvg-convert 2.60.0,
ImageMagick 7.1.2-15):

```bash
brand/mark/build-icons.sh            # all: wordmark, icons, previews, desktop
brand/mark/build-icons.sh wordmark   # brand/mark/wordmark.svg only
brand/mark/build-icons.sh icons      # web/packages/client/assets/web/ only
brand/mark/build-icons.sh desktop    # desktop/assets/desktop/ and desktop-icons.png only
brand/mark/build-icons.sh previews   # final-mark/ previews only
```

- Font: IBM Plex Sans Bold, version 3.006 (SIL Open Font License 1.1), from
  IBM's npm package `@ibm/plex-sans@2.0.0` via jsDelivr, checked against a
  SHA-256 in the script. It is downloaded for each run and never committed.
- Outputs in `web/packages/client/assets/web/` (Dablo's own brand folder, the
  only files under `web/` the brand work changes):
  - `android-chrome-192x192.png`, `android-chrome-512x512.png`: `mark.svg`.
  - `masking-512x512.png`: full-bleed purple with the d·b at 80%, inside the
    maskable safe zone (circle of radius 40%).
  - `monochrome.svg`: a copy of `mark-mono.svg`.
  - `wordmark.svg`: a copy of `wordmark.svg`. Lettering only, like the file it
    replaced: the client sets its colour through `fill`/`currentColor` (login
    page, home screen, desktop title bar), which a two-colour mark would not
    survive. It is sized by width (160 px home, 132/104/92 px login) or by
    height (18 px title bar); the viewBox is the tight box of the letters.
  - `icon.ico`: 16 (from `mark-16.svg`), 32, 48, 64, 128 and 256 px frames,
    stored as PNG.
- Outputs in `desktop/assets/desktop/` (the desktop app's icons; `badges/` there
  is not touched):
  - `icon.svg`: a copy of `mark.svg`.
  - `icon.png` (192: window icon, Windows and Linux tray), `icon@2x.png` (256),
    `icon@3x.png` (512): `mark.svg`.
  - `hicolor/16x16.png` (from `mark-16.svg`) to `hicolor/512x512.png`: the
    Linux icons (flatpak maker).
  - `icon.ico` (executable and Squirrel installer): 16 (from `mark-16.svg`),
    24, 32, 48, 64, 128 and 256 px frames, stored as PNG.
  - `icon.icns` (macOS): the tile on Apple's 1024 grid (824 px tile, 100 px
    margin), 16 to 1024 px, stored as PNG.
  - `iconTemplate.png` (macOS tray, a template image): the d·b alone in black on
    transparent, cropped to a 384 square around the letters, 192 px.
- Previews for the owner: `docs/superpowers/specs/2026-12-07-dablo-rebrand-assets/final-mark/`
  (`desktop-icons.png` is the desktop icons' contact sheet).
- PNGs carry no timestamps: a rerun with the same inputs gives the same bytes.
