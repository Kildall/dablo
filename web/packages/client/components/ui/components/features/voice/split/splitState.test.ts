import { expect, test } from "vitest";

import { canHidePanel, clampRatio, ratioFromPointer } from "./splitState";

test("ratioFromPointer maps the pointer to a ratio", () => {
  const ratio = ratioFromPointer(300, { top: 100, height: 800 }, 130, 120);
  expect(ratio).toBeCloseTo(0.25);
});

test("clampRatio keeps both panes above their minimums", () => {
  expect(clampRatio(0.01, 800, 130, 120)).toBeCloseTo(130 / 800);
  expect(clampRatio(0.99, 800, 130, 120)).toBeCloseTo(1 - 120 / 800);
  expect(clampRatio(0.5, 800, 130, 120)).toBeCloseTo(0.5);
});

test("a pane too small for both minimums yields the top minimum", () => {
  expect(clampRatio(0.1, 200, 130, 120)).toBeCloseTo(130 / 200);
  expect(clampRatio(0.9, 200, 130, 120)).toBeCloseTo(130 / 200);
  expect(clampRatio(0.5, 100, 130, 120)).toBe(1);
});

test("one panel always stays visible", () => {
  expect(canHidePanel("voice", { voice: true, text: false })).toBe(false);
  expect(canHidePanel("text", { voice: true, text: true })).toBe(true);
  expect(canHidePanel("voice", { voice: true, text: true })).toBe(true);
  expect(canHidePanel("text", { voice: false, text: true })).toBe(false);
});
