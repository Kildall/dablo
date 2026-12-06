import { afterAll, describe, expect, test, vi } from "vitest";

import { buildInvitePayload } from "./registrationInvitePayload";

// CI runs in UTC, where local time and UTC are the same thing: pin a zone
// that is not (UTC-3, no DST) before any Date is built
vi.stubEnv("TZ", "America/Argentina/Buenos_Aires");
afterAll(() => vi.unstubAllEnvs());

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

  test("the test zone is in effect", () =>
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(180));

  test("local expiry becomes UTC ISO", () =>
    expect(
      buildInvitePayload(
        { code: "", maxUses: "3", expiresAt: "2026-12-07T09:30" },
        now,
      ),
    ).toEqual({
      ok: true,
      data: { max_uses: 3, expires_at: "2026-12-07T12:30:00.000Z" },
    }));

  test("expiry is compared in local time", () => {
    // 09:30 local is 12:30Z, after now (12:00Z); 08:30 local is 11:30Z, before
    expect(
      buildInvitePayload(
        { code: "", maxUses: "", expiresAt: "2026-12-06T09:30" },
        now,
      ),
    ).toEqual({ ok: true, data: { expires_at: "2026-12-06T12:30:00.000Z" } });
    expect(
      buildInvitePayload(
        { code: "", maxUses: "", expiresAt: "2026-12-06T08:30" },
        now,
      ),
    ).toEqual({ ok: false, field: "expiresAt" });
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
