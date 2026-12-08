// Task 4: the spec's "The look". Corners follow the corner table (radius tokens
// here, literal radii in CSS by brand/postcss-radius.cjs), connected button groups
// follow the selector rule, icons are Material Symbols Rounded filled, IBM Plex
// Sans and soft-square avatars are the defaults, and stored profiles are moved to
// them once (brand/look/moveProfile.ts), and the login page's hero shows
// brand/look/login-art.svg, and the title bar shows the mark (brand/mark/mark.svg)
// instead of the lettering. Runs after name.mjs and wording.mjs.
import { substitute, writeFile } from "../engine.mjs";

const C = "packages/client";

const POSTCSS_CONFIG = `${C}/postcss.config.cjs`;
const WEB_THEME = `${C}/components/ui/themes/stoatWebTheme.ts`;
const BUTTON = `${C}/components/ui/components/design/Button.tsx`;
const THEME_STORE = `${C}/components/state/stores/Theme.ts`;
const APPEARANCE = `${C}/components/app/interface/settings/user/appearance/AppearanceMenu.tsx`;
const SYMBOL = `${C}/components/ui/components/utils/Symbol.tsx`;

// A circle of 22px or more becomes a soft square (32%).
const SOFT = '"32%"';

// The plugin is copied next to postcss.config.cjs and required relatively, so the
// same rules work in the image (/build) and in any scratch copy.
const corners = [
  writeFile({ id: "look/postcss-radius-plugin", file: `${C}/postcss-radius.cjs`, from: "postcss-radius.cjs" }),
  substitute({
    id: "look/postcss-radius-register",
    file: POSTCSS_CONFIG,
    find: '  plugins: [require("@pandacss/dev/postcss")()],\n',
    replace: `  plugins: [
    require("@pandacss/dev/postcss")(),
    // Dablo: corner table for literal radii (brand/postcss-radius.cjs)
    require("./postcss-radius.cjs")(),
  ],
`,
  }),
  // The tokens are set on <body> at runtime, so the PostCSS plugin never sees them.
  substitute({
    id: "look/radius-tokens",
    file: WEB_THEME,
    find: `    xs: "4px",
    sm: "8px",
    md: "12px",
    lg: "16px",
    li: "20px",
    xl: "28px",
    xli: "32px",
    xxl: "48px",
    full: "calc(infinity * 1px)",
`,
    replace: `    xs: "3px",
    sm: "6px",
    md: "8px",
    lg: "10px",
    li: "12px",
    xl: "12px",
    xli: "16px",
    xxl: "16px",
    full: "10px",
`,
  }),
  // Radii set from script, outside PostCSS: an 8px radius borrowed from a gap
  // token, and the drop-target outline of drag and drop.
  substitute({
    id: "look/file-carousel-radius",
    file: `${C}/components/ui/components/features/messaging/composition/FileCarousel.tsx`,
    find: 'borderRadius: "var(--gap-md)",',
    replace: 'borderRadius: "var(--borderRadius-sm)",',
    count: 2,
  }),
  substitute({
    id: "look/drop-target-radius",
    file: `${C}/components/ui/components/utils/Draggable.tsx`,
    find: 'borderRadius: "4px",',
    replace: 'borderRadius: "3px",',
  }),
];

// Option selectors (connected groups): one shape, 2px gaps (Row gap="xs"), outer
// ends 10px, inner corners 0, and the chosen option keeps the shape. Pill buttons
// are 10px (--max-radius), a round 36px icon button a soft square.
const MAX_RADIUS = { xs: "16px", sm: "20px", md: "28px", lg: "48px", xl: "68px" };
const selector = [
  substitute({
    id: "look/selector-one-shape",
    file: BUTTON,
    find: `  const shape = () =>
    style.group
      ? style.groupActive !== (style.group === "standard")
        ? "round"
        : "square"
      : style.shape;
`,
    replace: `  // Dablo: in a connected group the chosen option keeps the group's shape and
  // differs by colour only; standard groups keep upstream's shape change.
  const shape = () =>
    style.group
      ? style.group === "standard" && !style.groupActive
        ? "round"
        : "square"
      : style.shape;
`,
  }),
  ...Object.entries(MAX_RADIUS).map(([size, px]) =>
    substitute({
      id: `look/button-max-radius-${size}`,
      file: BUTTON,
      find: `"--max-radius": "${px}",`,
      replace: '"--max-radius": "10px",',
    }),
  ),
  // A colour swatch (a standard-group button with its own bg) shows its colour
  // whatever its state, and with soft corners the chosen one's shape barely
  // differs: it gets a ring.
  substitute({
    id: "look/swatch-chosen-ring",
    file: BUTTON,
    find: `      style={{
        "background-color": style.bg,
      }}
`,
    replace: `      style={{
        "background-color": style.bg,
        // Dablo: a chosen colour swatch is ringed
        outline:
          style.bg && style.groupActive
            ? "2px solid var(--md-sys-color-on-surface)"
            : undefined,
        "outline-offset": style.bg && style.groupActive ? "2px" : undefined,
      }}
`,
  }),
  substitute({
    id: "look/button-max-radius-icon",
    file: BUTTON,
    find: '        height: "36px",\n        "--max-radius": "18px",\n',
    replace: `        height: "36px",\n        "--max-radius": ${SOFT},\n`,
  }),
];

// Circles: 22px or more become soft squares (32%), smaller ones (status dots,
// slider thumbs, badges, role dots, the 16px mention avatars) stay round.
const soft = (id, file, find, count = 1) =>
  substitute({ id, file, find, replace: find.replace(/"(?:var\(--borderRadius-(?:full|circle)\)|50%|100%)"/, SOFT), count });

const circles = [
  // Avatars with an explicit circle shape (server icons, rail buttons, the bot
  // picker); avatars without a shape follow the avatar-shape setting.
  substitute({
    id: "look/avatar-circle-soft",
    file: `${C}/components/ui/components/design/Avatar.tsx`,
    find: `              !props.shape
                ? { "border-radius": \`\${state.theme.avatarRadius}%\` }
                : {}
`,
    replace: `              !props.shape
                ? { "border-radius": \`\${state.theme.avatarRadius}%\` }
                : props.shape === "circle" && (props.size ?? 32) >= 22
                  ? { "border-radius": ${SOFT} }
                  : {}
`,
  }),
  soft("look/server-rail-fold-ring", `${C}/src/interface/navigation/servers/ServerList.tsx`, 'borderRadius: "var(--borderRadius-circle)",'),
  soft("look/icon-button-round", `${C}/components/ui/components/design/IconButton.tsx`, 'borderRadius: "var(--borderRadius-full)",'),
  soft("look/category-button-icon", `${C}/components/ui/components/design/CategoryButton.tsx`, 'borderRadius: "var(--borderRadius-full)",'),
  soft(
    "look/autocomplete-user-avatar",
    `${C}/components/ui/components/features/texteditor/codeMirrorAutoComplete.ts`,
    '    "object-fit": "cover",\n    padding: "var(--gap-xxs)",\n    "border-radius": "var(--borderRadius-circle)",\n',
  ),
  soft("look/voice-speaking-ring", `${C}/components/ui/components/features/voice/VoiceChannelPreview.tsx`, 'borderRadius: "var(--borderRadius-circle)",'),
  soft("look/voice-pip-avatar", `${C}/components/ui/components/features/voice/callCard/VoiceCallCardPiP.tsx`, 'borderRadius: "var(--borderRadius-circle)",'),
  soft("look/file-input-round-preview", `${C}/components/ui/components/utils/files/FileInput.tsx`, 'borderRadius: "50%",', 2),
  soft("look/role-editor-preview-avatar", `${C}/components/app/interface/settings/server/roles/ServerRoleEditor.tsx`, 'borderRadius: "50%",'),
  soft("look/skeleton-avatar", `${C}/components/ui/components/utils/ListView2.tsx`, 'borderRadius: "var(--borderRadius-full)",'),
  // role colour swatches that fill a 36px CategoryButton icon
  soft("look/role-list-swatch", `${C}/components/app/interface/settings/server/roles/ServerRoleOverview.tsx`, 'borderRadius: "100%",'),
  soft(
    "look/channel-permissions-role-swatch",
    `${C}/components/app/interface/settings/channel/permissions/ChannelPermissionsOverview.tsx`,
    'borderRadius: "100%",',
  ),
  soft("look/message-avatar-container", `${C}/components/app/interface/channels/text/Message.tsx`, 'borderRadius: "var(--borderRadius-circle)",'),
  soft("look/image-cropper-circle", `${C}/components/ui/components/design/ImageCropper.tsx`, 'borderRadius: "100%",'),
  soft("look/colour-swatch", `${C}/components/ui/components/design/ColourPicker.tsx`, 'borderRadius: "50%",\n    cursor: "pointer",'),
];

// Icons: Material Symbols Rounded, filled. Call sites passing fill={...} for a
// state (favourite stars, per-user mutes) keep it.
const icons = [
  substitute({
    id: "look/symbol-rounded",
    file: SYMBOL,
    find: 'class={`material-symbols-${local.type ?? "outlined"} ',
    replace: 'class={`material-symbols-${local.type ?? "rounded"} ',
  }),
  // Checkbox and radio glyphs show "off" by their outline (FILL 0), so they stay
  // unfilled unless a call site passes fill.
  substitute({
    id: "look/symbol-state-glyphs",
    file: SYMBOL,
    find: 'export function Symbol(rawProps: Props & HTMLStyledProps<"span">) {\n',
    replace: `/**
 * Dablo: glyphs whose outline is the "off" state of a pair
 */
const STATE_GLYPHS = [
  "check_box_outline_blank",
  "check_box",
  "indeterminate_check_box",
  "radio_button_unchecked",
  "radio_button_checked",
  "toggle_off",
  "toggle_on",
];

/**
 * Dablo: symbols are filled unless fill is false; state glyphs stay unfilled
 * so that "off" and "on" differ
 * @param fill Fill passed by the call site
 * @param glyph Symbol name
 */
function isFilled(fill: boolean | undefined, glyph: unknown) {
  if (fill !== undefined) return fill;
  return !STATE_GLYPHS.includes(glyph as string);
}

export function Symbol(rawProps: Props & HTMLStyledProps<"span">) {
`,
  }),
  substitute({
    id: "look/symbol-filled",
    file: SYMBOL,
    find: '"FILL" ${local.fill ? 1 : 0}',
    replace: '"FILL" ${isFilled(local.fill, props.children) ? 1 : 0}',
  }),
  substitute({
    id: "look/mention-widget-at-icon",
    file: `${C}/components/ui/components/features/texteditor/codeMirrorWidgets.ts`,
    find: '      icon.innerText = "at";\n      icon.classList.add("material-symbols-outlined");\n',
    replace:
      '      icon.innerText = "at";\n      icon.classList.add("material-symbols-rounded");\n      icon.style.fontVariationSettings = \'"FILL" 1\';\n',
  }),
  substitute({
    id: "look/channel-widget-icon",
    file: `${C}/components/ui/components/features/texteditor/codeMirrorWidgets.ts`,
    find: '    icon.innerText = getChannelIcon(this.channel, "mention");\n    icon.classList.add("material-symbols-outlined");\n',
    replace:
      '    icon.innerText = getChannelIcon(this.channel, "mention");\n    icon.classList.add("material-symbols-rounded");\n    icon.style.fontVariationSettings = \'"FILL" 1\';\n',
  }),
  substitute({
    id: "look/category-button-chevron-selector",
    file: `${C}/components/ui/components/design/CategoryButton.tsx`,
    find: ".material-symbols-outlined",
    replace: ".material-symbols-rounded",
    count: 2,
  }),
  substitute({
    id: "look/server-sidebar-chevron-selector",
    file: `${C}/src/interface/navigation/channels/ServerSidebar.tsx`,
    find: ".material-symbols-outlined",
    replace: ".material-symbols-rounded",
    count: 2,
  }),
  // Outlined by style choice, not by state: filled like every other icon.
  substitute({
    id: "look/incident-notice-icon-filled",
    file: `${C}/components/ui/components/design/LoadingScreen.tsx`,
    find: '              fill={current.impact === "maintenance"}\n',
    replace: "",
  }),
  substitute({
    id: "look/emoji-picker-history-filled",
    file: `${C}/components/ui/components/features/messaging/composition/picker/EmojiPicker.tsx`,
    find: '                      symbol: "history",\n                      fill: false,\n',
    replace: '                      symbol: "history",\n                      fill: true,\n',
  }),
];

// Defaults, the avatar-shape preset, and the one-time move of stored profiles.
const profile = [
  writeFile({
    id: "look/move-profile-module",
    file: `${C}/components/state/stores/dabloMoveProfile.ts`,
    from: "look/moveProfile.ts",
  }),
  substitute({
    id: "look/move-profile-import",
    file: THEME_STORE,
    find: 'import { AbstractStore } from ".";\n',
    replace: 'import { AbstractStore } from ".";\nimport { moveProfile } from "./dabloMoveProfile";\n',
  }),
  substitute({
    id: "look/move-profile-marker-field",
    file: THEME_STORE,
    find: "  avatarRadius: number;\n};\n",
    replace: `  avatarRadius: number;

  /**
   * Dablo: whether this profile was moved to Dablo's look (dabloMoveProfile.ts)
   */
  dabloLookMoved: boolean;
};
`,
  }),
  substitute({
    id: "look/default-font",
    file: THEME_STORE,
    find: '      interfaceFont: "Inter",\n',
    replace: '      interfaceFont: "IBM Plex Sans Variable",\n',
  }),
  substitute({
    id: "look/default-avatar-radius",
    file: THEME_STORE,
    find: "      avatarRadius: 50,\n    };\n",
    replace: "      avatarRadius: 32,\n      dabloLookMoved: true,\n    };\n",
  }),
  // clean() validates the stored theme when it is hydrated (components/state/index.tsx).
  substitute({
    id: "look/move-profile-on-hydrate",
    file: THEME_STORE,
    find: "  clean(input: Partial<TypeTheme>): TypeTheme {\n    const data: TypeTheme = this.default();\n",
    replace: `  clean(stored: Partial<TypeTheme>): TypeTheme {
    // Dablo: move an upstream profile to Dablo's look once
    const input = moveProfile(stored);
    const data: TypeTheme = this.default();
`,
  }),
  substitute({
    id: "look/avatar-preset-rounded-active",
    file: APPEARANCE,
    find: "groupActive={state.theme.avatarRadius === 15}",
    replace: "groupActive={state.theme.avatarRadius === 32}",
  }),
  substitute({
    id: "look/avatar-preset-rounded-set",
    file: APPEARANCE,
    find: "onPress={() => (state.theme.avatarRadius = 15)}",
    replace: "onPress={() => (state.theme.avatarRadius = 32)}",
  }),
  substitute({
    id: "look/avatar-preset-custom",
    file: APPEARANCE,
    find: `(state.theme.avatarRadius > 0 && state.theme.avatarRadius < 15) ||
            (state.theme.avatarRadius > 15 && state.theme.avatarRadius < 50)`,
    replace: `(state.theme.avatarRadius > 0 && state.theme.avatarRadius < 32) ||
            (state.theme.avatarRadius > 32 && state.theme.avatarRadius < 50)`,
  }),
];

// Login art: the hero panel's empty space (wording/auth-upsell-mount removed the
// app upsell) gets brand/look/login-art.svg, a decorative layer behind the
// wordmark. It sits in <Hero>, not in <Brand>, so Brand's "& svg" rule never
// reaches it; the svg component spreads its props on <svg>, so class and
// aria-hidden land on the root element.
const AUTH_PAGE = `${C}/components/auth/src/AuthPage.tsx`;
const loginArt = [
  writeFile({
    id: "look/login-art-file",
    file: `${C}/components/auth/src/dablo-login-art.svg`,
    from: "look/login-art.svg",
  }),
  // wording/auth-footer-bluesky-import removed the import before this one.
  substitute({
    id: "look/login-art-import",
    file: AUTH_PAGE,
    find: 'import GitHub from "./flows/github.svg?component-solid";\n',
    replace: `import LoginArt from "./dablo-login-art.svg?component-solid";
import GitHub from "./flows/github.svg?component-solid";
`,
  }),
  substitute({
    id: "look/login-art-class",
    file: AUTH_PAGE,
    find: 'const Brand = styled("div", {\n',
    replace: `/**
 * Dablo: the login art fills the hero, under the wordmark
 */
const loginArt = css({
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  zIndex: 0,
  pointerEvents: "none",
});

const Brand = styled("div", {
`,
  }),
  substitute({
    id: "look/login-art-mount",
    file: AUTH_PAGE,
    find: '        <Hero>\n          <Brand aria-hidden="true">\n',
    replace: '        <Hero>\n          <LoginArt aria-hidden="true" class={loginArt} />\n          <Brand aria-hidden="true">\n',
  }),
];

// Title bar mark: the desktop title bar (and the browser's, while disconnected)
// shows brand/mark/mark.svg, the d·b tile, in place of the "Dablo" lettering. The
// file is copied unchanged next to Titlebar.tsx. 18px high as the lettering was,
// and 18px wide so it stays square. Base's \`fill\` is inherited, and the mark's
// shapes carry their own fill attributes, which win over inherited values, so
// the tile keeps its purple and white; no extra CSS rule is needed. mark.svg has
// no accessible name of its own (the wordmark had role and aria-label), so the
// element gets them; the component spreads its props on <svg>.
const TITLEBAR = `${C}/components/app/interface/desktop/Titlebar.tsx`;
const titlebarMark = [
  writeFile({
    id: "look/titlebar-mark-file",
    file: `${C}/components/app/interface/desktop/dablo-mark.svg`,
    from: "mark/mark.svg",
  }),
  // organize-imports order: "./" sorts after "../".
  substitute({
    id: "look/titlebar-mark-import",
    file: TITLEBAR,
    find: `import Wordmark from "../../../../public/assets/web/wordmark.svg?component-solid";
import { pendingUpdate } from "../../../../src/serviceWorkerInterface";
`,
    replace: `import { pendingUpdate } from "../../../../src/serviceWorkerInterface";
import DabloMark from "./dablo-mark.svg?component-solid";
`,
  }),
  substitute({
    id: "look/titlebar-mark-mount",
    file: TITLEBAR,
    find: `              <Wordmark
                class={css({
                  height: "18px",
                  marginBlockStart: "1px",
                })}
              />{" "}
`,
    replace: `              <DabloMark
                role="img"
                aria-label="Dablo"
                class={css({
                  height: "18px",
                  width: "18px",
                  flexShrink: 0,
                  marginBlockStart: "1px",
                })}
              />{" "}
`,
  }),
];

export default [...corners, ...selector, ...circles, ...icons, ...profile, ...loginArt, ...titlebarMark];
