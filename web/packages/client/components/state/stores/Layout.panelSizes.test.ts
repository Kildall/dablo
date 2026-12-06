import { describe, expect, test, vi } from "vitest";

import type { State } from "..";

import { type TypeLayout, Layout } from "./Layout";

vi.mock("@revolt/instance/Instance", () => ({
  default: { relPath: (path: string) => path },
}));
vi.mock("@revolt/routing", () => ({ paramsFromPathname: () => ({}) }));

/**
 * Build a store whose state holds what `clean` makes of the given partial
 * data, as it does after a reload
 */
function storeWith(input: Partial<TypeLayout>) {
  const cleaned = new Layout({} as State).clean(input);
  return new Layout({
    get: () => cleaned,
    set: vi.fn(),
  } as unknown as State);
}

describe("Layout store: panel sizes", () => {
  test("panelSizes default to empty", () => {
    expect(new Layout({} as State).default().panelSizes).toEqual({});
    expect(new Layout({} as State).clean({}).panelSizes).toEqual({});
  });

  test("clean keeps a stored ratio", () => {
    const reloaded = storeWith(
      JSON.parse(JSON.stringify({ panelSizes: { VOICE_TEXT_DIVIDER: 0.3 } })),
    );
    expect(reloaded.getPanelSize("VOICE_TEXT_DIVIDER", 0.4)).toBe(0.3);
  });

  test("clean drops non-numbers, NaN and values outside 0.05–0.95", () => {
    const sizes = {
      text: "0.5",
      empty: null,
      nan: NaN,
      infinite: Infinity,
      tooSmall: 0.01,
      tooLarge: 0.99,
      lowest: 0.05,
      highest: 0.95,
      middle: 0.5,
    };
    const cleaned = new Layout({} as State).clean({
      panelSizes: sizes as unknown as Record<string, number>,
    });
    expect(cleaned.panelSizes).toEqual({
      lowest: 0.05,
      highest: 0.95,
      middle: 0.5,
    });

    const layout = new Layout({} as State);
    expect(layout.clean({ panelSizes: null as never }).panelSizes).toEqual({});
  });

  test("getPanelSize falls back to the default", () => {
    expect(storeWith({}).getPanelSize("VOICE_TEXT_DIVIDER", 0.4)).toBe(0.4);

    const other = storeWith({ panelSizes: { other: 0.7 } });
    expect(other.getPanelSize("VOICE_TEXT_DIVIDER", 0.4)).toBe(0.4);
  });
});
