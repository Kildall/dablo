import { describe, expect, test } from "vitest";

import { buildInvitePayload } from "./registrationInvitePayload";

const now = new Date("2026-12-06T12:00:00Z");

describe("buildInvitePayload", () => {
  test("all empty -> empty payload", () =>
    expect(
      buildInvitePayload({ code: "", maxUses: "", expiresAt: "" }, now),
    ).toEqual({ ok: true, data: {} }));

  test("whitespace-only fields count as empty", () =>
    expect(
      buildInvitePayload({ code: "  ", maxUses: " ", expiresAt: " " }, now),
    ).toEqual({ ok: true, data: {} }));

  test("code trimmed and validated", () => {
    expect(
      buildInvitePayload(
        { code: " friends-2026 ", maxUses: "", expiresAt: "" },
        now,
      ),
    ).toEqual({ ok: true, data: { code: "friends-2026" } });
    expect(
      buildInvitePayload({ code: "a!", maxUses: "", expiresAt: "" }, now),
    ).toEqual({ ok: false, field: "code" });
    expect(
      buildInvitePayload({ code: "ab", maxUses: "", expiresAt: "" }, now),
    ).toEqual({ ok: false, field: "code" });
    expect(
      buildInvitePayload(
        { code: "a".repeat(65), maxUses: "", expiresAt: "" },
        now,
      ),
    ).toEqual({ ok: false, field: "code" });
  });

  test.each(["0", "-1", "1.5", "abc", "1e3"])("max uses %s rejected", (v) =>
    expect(
      buildInvitePayload({ code: "", maxUses: v, expiresAt: "" }, now),
    ).toEqual({ ok: false, field: "maxUses" }),
  );

  test("local expiry becomes UTC ISO", () => {
    const r = buildInvitePayload(
      { code: "", maxUses: "3", expiresAt: "2026-12-07T09:30" },
      now,
    );
    expect(r).toEqual({
      ok: true,
      data: {
        max_uses: 3,
        expires_at: new Date("2026-12-07T09:30").toISOString(),
      },
    });
  });

  test("past expiry rejected", () =>
    expect(
      buildInvitePayload(
        { code: "", maxUses: "", expiresAt: "2026-12-01T00:00" },
        now,
      ),
    ).toEqual({ ok: false, field: "expiresAt" }));

  test("unparseable expiry rejected", () =>
    expect(
      buildInvitePayload({ code: "", maxUses: "", expiresAt: "nope" }, now),
    ).toEqual({ ok: false, field: "expiresAt" }));
});
