// Task 4: the one-time move of stored themes (brand/look/moveProfile.ts, the same
// file the rules copy into the client) and the look rules applied to the real
// client (BRAND_WEB_ROOT; `scripts/dev/pi-brand.sh test` sets it).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyRules } from "../engine.mjs";
import rules from "../rules/index.mjs";
import { moveProfile } from "../look/moveProfile.ts";

const BRAND = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WEB = process.env.BRAND_WEB_ROOT;
const skip = !WEB && "BRAND_WEB_ROOT is not set (run via scripts/dev/pi-brand.sh test)";
const CLIENT = "packages/client";
const PLEX = "IBM Plex Sans Variable";

test("an upstream profile with Inter and round avatars is moved once", () => {
  assert.deepEqual(moveProfile({ interfaceFont: "Inter", avatarRadius: 50, mode: "dark" }), {
    interfaceFont: PLEX,
    avatarRadius: 32,
    mode: "dark",
    dabloLookMoved: true,
  });
});

test("a moved profile is returned unchanged, even with Inter and circles", () => {
  const stored = { interfaceFont: "Inter", avatarRadius: 50, dabloLookMoved: true };
  assert.equal(moveProfile(stored), stored);
  assert.deepEqual(stored, { interfaceFont: "Inter", avatarRadius: 50, dabloLookMoved: true });
});

test("other stored choices are kept", () => {
  assert.deepEqual(moveProfile({ interfaceFont: "Lexend", avatarRadius: 20 }), {
    interfaceFont: "Lexend",
    avatarRadius: 20,
    dabloLookMoved: true,
  });
});

test("a missing theme is unchanged", () => {
  assert.equal(moveProfile(undefined), undefined);
  assert.equal(moveProfile(null), null);
});

test("the stored object is not mutated", () => {
  const stored = { interfaceFont: "Inter", avatarRadius: 50 };
  moveProfile(stored);
  assert.deepEqual(stored, { interfaceFont: "Inter", avatarRadius: 50 });
});

let root;
// Built once: copying the client and applying every rule takes a few seconds.
function branded() {
  if (!root) {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "look-"));
    fs.cpSync(path.join(WEB, CLIENT), path.join(root, CLIENT), {
      recursive: true,
      filter: (src) => path.basename(src) !== "node_modules",
    });
    applyRules(root, rules);
  }
  return root;
}
const read = (rel) => fs.readFileSync(path.join(branded(), CLIENT, rel), "utf8");

test("the shipped move is the tested move, run when the theme is hydrated", { skip }, () => {
  assert.equal(
    read("components/state/stores/dabloMoveProfile.ts"),
    fs.readFileSync(path.join(BRAND, "look/moveProfile.ts"), "utf8"),
  );
  const theme = read("components/state/stores/Theme.ts");
  assert.match(theme, /import \{ moveProfile \} from "\.\/dabloMoveProfile";/);
  assert.match(theme, /clean\(stored: Partial<TypeTheme>\): TypeTheme \{[^}]*const input = moveProfile\(stored\);/);
  assert.match(theme, /dabloLookMoved: boolean;/);
});

test("new profiles get IBM Plex Sans, soft-square avatars and the marker", { skip }, () => {
  const theme = read("components/state/stores/Theme.ts");
  const defaults = theme.slice(theme.indexOf("default(): TypeTheme {"), theme.indexOf("clean("));
  assert.match(defaults, /interfaceFont: "IBM Plex Sans Variable",/);
  assert.match(defaults, /avatarRadius: 32,/);
  assert.match(defaults, /dabloLookMoved: true,/);
});

test("the avatar 'Rounded' preset is 32 and Custom excludes it", { skip }, () => {
  const menu = read("components/app/interface/settings/user/appearance/AppearanceMenu.tsx");
  assert.ok(!/avatarRadius (===|=|<|>) 15\b/.test(menu));
  assert.match(menu, /groupActive=\{state\.theme\.avatarRadius === 32\}/);
  assert.match(menu, /\(state\.theme\.avatarRadius = 32\)/);
  assert.match(menu, /avatarRadius > 0 && state\.theme\.avatarRadius < 32\) \|\|\s+\(state\.theme\.avatarRadius > 32 && state\.theme\.avatarRadius < 50\)/);
});

test("the PostCSS plugin is shipped and registered after Panda", { skip }, () => {
  assert.equal(read("postcss-radius.cjs"), fs.readFileSync(path.join(BRAND, "postcss-radius.cjs"), "utf8"));
  const config = read("postcss.config.cjs");
  assert.ok(config.indexOf('require("@pandacss/dev/postcss")()') < config.indexOf('require("./postcss-radius.cjs")()'));
});

test("radius tokens follow the corner table; full is 10px, circle stays", { skip }, () => {
  const theme = read("components/ui/themes/stoatWebTheme.ts");
  const want = { none: "0px", xs: "3px", sm: "6px", md: "8px", lg: "10px", li: "12px", xl: "12px", xli: "16px", xxl: "16px", full: "10px", circle: "100%" };
  for (const [k, v] of Object.entries(want)) assert.match(theme, new RegExp(`\\n    ${k}: "${v}",\\n`), k);
});

test("connected groups keep one shape with 10px outer ends", { skip }, () => {
  const button = read("components/ui/components/design/Button.tsx");
  assert.match(button, /style\.group === "standard" && !style\.groupActive\s+\? "round"\s+: "square"/);
  for (const size of ["16px", "20px", "28px", "48px", "68px", "18px"]) assert.ok(!button.includes(`"--max-radius": "${size}"`), size);
  assert.equal(button.split('"--max-radius": "10px"').length - 1, 5);
  assert.ok(button.includes('"--max-radius": "32%"'));
});

test("a chosen colour swatch is ringed", { skip }, () => {
  const button = read("components/ui/components/design/Button.tsx");
  assert.match(button, /outline:\s*style\.bg && style\.groupActive\s*\? "2px solid var\(--md-sys-color-on-surface\)"/);
  assert.match(button, /"outline-offset": style\.bg && style\.groupActive \? "2px" : undefined/);
});

test("icons default to Material Symbols Rounded, filled", { skip }, () => {
  const symbol = read("components/ui/components/utils/Symbol.tsx");
  assert.ok(symbol.includes('material-symbols-${local.type ?? "rounded"}'));
  const base = path.join(branded(), CLIENT);
  const outlined = ["src", "components"]
    .flatMap((d) => fs.globSync(`${d}/**/*.{ts,tsx}`, { cwd: base }))
    .filter((rel) => fs.readFileSync(path.join(base, rel), "utf8").includes("material-symbols-outlined"));
  assert.deepEqual(outlined, []);
});

// Glyphs whose outline (FILL 0) is the "off" state of a pair: filling them by
// default would make "off" look like "on".
const STATE_GLYPH = /^(check_box(_outline_blank)?|indeterminate_check_box|radio_button_(un)?checked|toggle_(on|off))$/;

test("checkbox and radio glyphs stay unfilled unless fill is passed", { skip }, () => {
  const symbol = read("components/ui/components/utils/Symbol.tsx");
  assert.ok(symbol.includes('"FILL" ${isFilled(local.fill, props.children) ? 1 : 0}'));
  const listed = /const STATE_GLYPHS = \[([^\]]*)\];/.exec(symbol);
  assert.ok(listed, "STATE_GLYPHS list in Symbol.tsx");
  const glyphs = [...listed[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  for (const g of ["check_box_outline_blank", "check_box", "radio_button_unchecked", "radio_button_checked"]) {
    assert.ok(glyphs.includes(g), g);
  }
  assert.match(symbol, /if \(fill !== undefined\) return fill;\s+return !STATE_GLYPHS\.includes\(glyph as string\);/);

  // every state glyph the client uses is covered
  const base = path.join(branded(), CLIENT);
  const used = new Set();
  for (const rel of ["src", "components"].flatMap((d) => fs.globSync(`${d}/**/*.tsx`, { cwd: base }))) {
    const text = fs.readFileSync(path.join(base, rel), "utf8");
    for (const m of text.matchAll(/<Symbol\b[^>]*>\s*([a-z_0-9]+)\s*<\/Symbol>/g)) if (STATE_GLYPH.test(m[1])) used.add(m[1]);
  }
  assert.ok(used.size > 0, "the client uses state glyphs");
  assert.deepEqual([...used].filter((g) => !glyphs.includes(g)), []);
});

test("avatars, server icons and round icon buttons of 22px or more are soft squares", { skip }, () => {
  const avatar = read("components/ui/components/design/Avatar.tsx");
  assert.match(avatar, /props\.shape === "circle" && \(props\.size \?\? 32\) >= 22\s+\? \{ "border-radius": "32%" \}/);
  const soft = {
    "components/ui/components/design/IconButton.tsx": 1,
    "components/ui/components/design/CategoryButton.tsx": 1,
    "src/interface/navigation/servers/ServerList.tsx": 1,
    "components/ui/components/features/texteditor/codeMirrorAutoComplete.ts": 1,
    "components/ui/components/features/voice/VoiceChannelPreview.tsx": 1,
    "components/ui/components/features/voice/callCard/VoiceCallCardPiP.tsx": 1,
    "components/ui/components/utils/files/FileInput.tsx": 2,
    "components/app/interface/settings/server/roles/ServerRoleEditor.tsx": 1,
    "components/ui/components/utils/ListView2.tsx": 1,
    "components/app/interface/settings/server/roles/ServerRoleOverview.tsx": 1,
    "components/app/interface/settings/channel/permissions/ChannelPermissionsOverview.tsx": 1,
    "components/app/interface/channels/text/Message.tsx": 1,
    "components/ui/components/design/ImageCropper.tsx": 1,
    "components/ui/components/design/ColourPicker.tsx": 1,
  };
  for (const [rel, n] of Object.entries(soft)) assert.equal(read(rel).split('"32%"').length - 1, n, rel);
});

test("the login art is shipped as is and mounted in the hero, under the wordmark", { skip }, () => {
  assert.equal(
    read("components/auth/src/dablo-login-art.svg"),
    fs.readFileSync(path.join(BRAND, "look/login-art.svg"), "utf8"),
  );
  const page = read("components/auth/src/AuthPage.tsx");
  assert.ok(page.includes('import LoginArt from "./dablo-login-art.svg?component-solid";\n'));
  const cls = /const loginArt = css\(\{([^}]*)\}\);/.exec(page);
  assert.ok(cls, "loginArt class");
  for (const decl of ['position: "absolute"', "inset: 0", 'width: "100%"', 'height: "100%"', "zIndex: 0", 'pointerEvents: "none"']) {
    assert.ok(cls[1].includes(decl), decl);
  }
  const hero = page.slice(page.indexOf("        <Hero>\n"), page.indexOf("        </Hero>\n"));
  assert.ok(hero, "<Hero> in the JSX");
  assert.equal(page.split("<LoginArt ").length - 1, 1, "mounted once");
  const art = hero.indexOf('<LoginArt aria-hidden="true" class={loginArt} />');
  assert.ok(art > 0, "the art is inside <Hero>");
  // before the wordmark in the DOM; Brand's zIndex 1 keeps the wordmark above it
  assert.ok(art < hero.indexOf('<Brand aria-hidden="true">'));
  assert.match(page, /const Brand = styled\("div", \{\n  base: \{\n    position: "relative",\n    zIndex: 1,\n/);
  assert.ok(!hero.includes("<AppUpsell"));
});

test("the title bar shows the mark, square and 18px, instead of the lettering", { skip }, () => {
  const dir = "components/app/interface/desktop";
  assert.equal(
    read(`${dir}/dablo-mark.svg`),
    fs.readFileSync(path.join(BRAND, "mark/mark.svg"), "utf8"),
  );
  const bar = read(`${dir}/Titlebar.tsx`);
  assert.ok(bar.includes('import DabloMark from "./dablo-mark.svg?component-solid";\n'));
  assert.ok(!bar.includes("wordmark.svg"), "no wordmark import");
  assert.ok(!/<Wordmark\b/.test(bar), "no wordmark element");
  assert.equal(bar.split("<DabloMark").length - 1, 1, "mounted once");
  const el = /<DabloMark\n([\s\S]*?)\/>\{" "\}/.exec(bar);
  assert.ok(el, "the mark element");
  for (const attr of ['role="img"', 'aria-label="Dablo"', 'height: "18px"', 'width: "18px"', "flexShrink: 0"]) {
    assert.ok(el[1].includes(attr), attr);
  }
  // inside <Title>, where the lettering was
  const title = bar.slice(bar.indexOf("            <Title\n"), bar.indexOf("            </Title>\n"));
  assert.ok(title.includes("<DabloMark"), "the mark is in <Title>");
  // nothing in the bar flattens the mark's own fills
  assert.ok(!/fill:\s*"currentColor"/.test(bar));
  assert.ok(!/"& svg/.test(bar));
});
