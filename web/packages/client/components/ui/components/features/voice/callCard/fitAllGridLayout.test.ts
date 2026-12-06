import { expect, test } from "vitest";

import { computeFitAllGrid } from "./fitAllGridLayout";

test("nothing to lay out", () => {
  expect(computeFitAllGrid(0, 400, 3)).toBeNull();
});

test("two tiles in a wide pane sit side by side", () => {
  expect(computeFitAllGrid(1200, 400, 2)!.columns).toBe(2);
});

test("every tile fits inside the pane", () => {
  const panes: [number, number, number][] = [
    [800, 300, 5],
    [400, 900, 4],
    [1600, 200, 9],
  ];

  for (const [w, h, n] of panes) {
    const g = computeFitAllGrid(w, h, n)!;
    const usedHeight = g.rows * g.tileHeight + (g.rows - 1) * 8;
    const usedWidth = g.columns * g.tileWidth + (g.columns - 1) * 8;

    expect(g.columns * g.rows).toBeGreaterThanOrEqual(n);
    expect(usedHeight).toBeLessThanOrEqual(h - 16 + 0.5);
    expect(usedWidth).toBeLessThanOrEqual(w - 16 + 0.5);
  }
});

test("tiles never exceed 480 px wide", () => {
  const panes: [number, number, number][] = [
    [3000, 2000, 1],
    [4000, 1500, 3],
    [2000, 1200, 4],
  ];

  for (const [w, h, n] of panes) {
    expect(computeFitAllGrid(w, h, n)!.tileWidth).toBeLessThanOrEqual(480);
  }

  expect(computeFitAllGrid(3000, 2000, 1)!.tileWidth).toBe(480);
});

test("capped tiles prefer one row over stacking", () => {
  const two = computeFitAllGrid(1600, 900, 2)!;
  expect([two.columns, two.rows]).toEqual([2, 1]);

  const three = computeFitAllGrid(1920, 700, 3)!;
  expect([three.columns, three.rows]).toEqual([3, 1]);

  const four = computeFitAllGrid(1920, 1080, 4)!;
  expect([four.columns, four.rows]).toEqual([2, 2]);
});

test("a 130 px pane makes tiles compact and hides overlays", () => {
  const g = computeFitAllGrid(1000, 130, 6)!;
  expect(g.compact).toBe(true);
  expect(g.hideOverlay).toBe(true);
});
