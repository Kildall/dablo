/* eslint-disable no-undef */
// Dablo brand layer: the corner table of the rebrand spec ("The look", 1) for
// literal radii in the client's CSS (Panda's generated CSS and CSS imported from
// node_modules, e.g. mdui's shape tokens). The rule look/postcss-radius-plugin
// copies this file into packages/client and look/postcss-radius-register adds it
// to postcss.config.cjs after Panda. Plain PostCSS 8 plugin, no dependencies.
// Tested by brand/test/radius.test.mjs.

// Upstream radius (px) up to `max` becomes `to`; larger becomes 16px.
const STEPS = [
  { max: 4, to: "3px" },
  { max: 8, to: "6px" },
  { max: 12, to: "8px" },
  { max: 16, to: "10px" },
  { max: 28, to: "12px" },
];
const LARGEST = "16px";
// "Always a pill" radii (999px, 9999px, mdui's 1000rem) become the pill value.
const PILL_FROM_PX = 100;
const PILL = "10px";
const PX_PER_REM = 16;

const RADIUS_PROP =
  /^(?:-webkit-)?border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius$/;
const MDUI_SHAPE_TOKEN = /^--mdui-shape-corner-/;

/**
 * Split a value at top-level separators (whitespace, "/" or ","), keeping the
 * separators and anything inside parentheses intact.
 * @param {string} value
 * @param {RegExp} sep single-character separator test
 * @returns {string[]} alternating parts and separators
 */
function split(value, sep) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (depth === 0 && sep.test(ch)) {
      parts.push(current, ch);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts;
}

/**
 * @param {string} token one radius value, no separators
 * @returns {string}
 */
function mapOne(token) {
  const length = /^(\d*\.?\d+)(px|rem|em)$/i.exec(token);
  if (length) {
    const px =
      Number(length[1]) * (length[2].toLowerCase() === "px" ? 1 : PX_PER_REM);
    if (px === 0) return token;
    if (px >= PILL_FROM_PX) return PILL;
    const step = STEPS.find((s) => px <= s.max);
    return step ? step.to : LARGEST;
  }
  const clamp = /^clamp\((.*)\)$/i.exec(token);
  if (clamp) {
    const args = split(clamp[1], /,/).filter((_, i) => i % 2 === 0);
    if (args.length === 3) {
      const largest = args[2].trim();
      const mapped = mapOne(largest);
      if (mapped !== largest) return mapped;
    }
  }
  return token;
}

/**
 * Map a radius value by the corner table. Percentages, keywords, var() and
 * unknown functions are unchanged; clamp() maps to its largest value.
 * @param {string} value
 * @returns {string}
 */
function mapRadius(value) {
  return split(value, /[\s/]/)
    .map((part, i) => (i % 2 === 0 && part !== "" ? mapOne(part) : part))
    .join("");
}

/**
 * PostCSS plugin creator. Runs at OnceExit so CSS that Panda generates in an
 * earlier plugin is included.
 */
function dabloRadius() {
  return {
    postcssPlugin: "dablo-radius",
    OnceExit(root) {
      root.walkDecls((decl) => {
        if (!RADIUS_PROP.test(decl.prop) && !MDUI_SHAPE_TOKEN.test(decl.prop)) {
          return;
        }
        const mapped = mapRadius(decl.value);
        if (mapped !== decl.value) decl.value = mapped;
      });
    },
  };
}
dabloRadius.postcss = true;
dabloRadius.mapRadius = mapRadius;

module.exports = dabloRadius;
