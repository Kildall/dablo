// Task 4: the corner table of the spec ("The look", 1) as applied to literal radii
// in the client's generated CSS by brand/postcss-radius.cjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import radius from "../postcss-radius.cjs";

const { mapRadius } = radius;

test("single lengths follow the corner table", () => {
  const cases = {
    "1px": "3px",
    "4px": "3px",
    "5px": "6px",
    "8px": "6px",
    "12px": "8px",
    "14px": "10px",
    "16px": "10px",
    "28px": "12px",
    "30px": "16px",
    "48px": "16px",
    "60px": "16px",
  };
  for (const [from, to] of Object.entries(cases)) assert.equal(mapRadius(from), to, from);
});

test("pill-sized lengths become 10px", () => {
  assert.equal(mapRadius("999px"), "10px");
  assert.equal(mapRadius("9999px"), "10px");
  assert.equal(mapRadius("1000rem"), "10px");
});

test("rem and em count as 16px", () => {
  assert.equal(mapRadius("0.25rem"), "3px");
  assert.equal(mapRadius("0.5rem"), "6px");
  assert.equal(mapRadius("0.75rem"), "8px");
  assert.equal(mapRadius("1rem"), "10px");
  assert.equal(mapRadius("1.75rem"), "12px");
  assert.equal(mapRadius("1em"), "10px");
});

test("zero, percentages, keywords and variables are unchanged", () => {
  for (const v of ["0", "0px", "50%", "100%", "inherit", "var(--borderRadius-full)", "var(--max-radius)"]) {
    assert.equal(mapRadius(v), v);
  }
});

test("multi-value and elliptical radii are mapped per value", () => {
  assert.equal(mapRadius("16px 16px 16px 5px"), "10px 10px 10px 6px");
  assert.equal(mapRadius("4px 4px 0 0"), "3px 3px 0 0");
  assert.equal(mapRadius("var(--max-radius) 0 0 var(--max-radius)"), "var(--max-radius) 0 0 var(--max-radius)");
  assert.equal(mapRadius("8px / 16px"), "6px / 10px");
});

test("clamp() is mapped by its largest value", () => {
  assert.equal(mapRadius("clamp(28px,3vw,48px)"), "16px");
  assert.equal(mapRadius("clamp(28px, 3vw, 48px)"), "16px");
  assert.equal(mapRadius("clamp(4px, 1vw, var(--x))"), "clamp(4px, 1vw, var(--x))");
});

test("unknown functions are unchanged", () => {
  for (const v of ["calc(100% - 4px)", "min(8px, 2vw)", "env(safe-area-inset-top)"]) {
    assert.equal(mapRadius(v), v);
  }
});

// A stand-in for a PostCSS root: the plugin only walks declarations.
function fakeRoot(decls) {
  return { walkDecls: (fn) => decls.forEach(fn) };
}

test("the plugin rewrites radius declarations and mdui shape tokens only", () => {
  const decls = [
    { prop: "border-radius", value: "12px" },
    { prop: "border-top-left-radius", value: "28px" },
    { prop: "border-start-end-radius", value: "30px" },
    { prop: "-webkit-border-radius", value: "4px" },
    { prop: "--mdui-shape-corner-small", value: "0.5rem" },
    { prop: "--mdui-shape-corner-full", value: "1000rem" },
    { prop: "--max-radius", value: "20px" },
    { prop: "padding", value: "12px" },
    { prop: "border", value: "1px solid red" },
  ];
  const plugin = radius();
  assert.equal(plugin.postcssPlugin, "dablo-radius");
  plugin.OnceExit(fakeRoot(decls));
  assert.deepEqual(
    decls.map((d) => d.value),
    ["8px", "12px", "16px", "3px", "6px", "10px", "20px", "12px", "1px solid red"],
  );
});

test("the plugin is a PostCSS 8 plugin creator", () => {
  assert.equal(radius.postcss, true);
});
