import { describe, expect, test } from "vitest";

import { filterInviteTargets } from "./inviteToServer";

const s = [
  { id: "1", name: "beta" },
  { id: "2", name: "Alpha" },
  { id: "3", name: "gamma" },
];

describe("filterInviteTargets", () => {
  test("sorts by name", () =>
    expect(filterInviteTargets(s, "").map((x) => x.id)).toEqual([
      "2",
      "1",
      "3",
    ]));

  test("filters case-insensitively and trims", () =>
    expect(filterInviteTargets(s, "  ALP ").map((x) => x.id)).toEqual(["2"]));

  test("caps the list", () =>
    expect(
      filterInviteTargets(
        Array.from({ length: 15 }, (_, i) => ({ id: `${i}`, name: `s${i}` })),
        "",
      ),
    ).toHaveLength(10));

  test("no match -> empty", () =>
    expect(filterInviteTargets(s, "zzz")).toEqual([]));
});
