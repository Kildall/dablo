import { describe, expect, test } from "vitest";

import type { RegistrationInvite } from "@stoat/lib/dablo/types";

import { canRevokeInvite, inviteStatus } from "./inviteStatus";

const now = new Date("2026-12-06T12:00:00Z");

const base: RegistrationInvite = {
  code: "abc12345",
  created_by: "01ADMIN",
  created_at: "2026-12-01T00:00:00Z",
  times_used: 0,
  claims: [],
  revoked: false,
};

describe("inviteStatus", () => {
  test("revoked wins over everything", () =>
    expect(
      inviteStatus(
        {
          ...base,
          revoked: true,
          expires_at: "2020-01-01T00:00:00Z",
          max_uses: 1,
          times_used: 1,
        },
        now,
      ),
    ).toBe("revoked"));

  test("expired at the boundary", () =>
    expect(
      inviteStatus({ ...base, expires_at: "2026-12-06T12:00:00Z" }, now),
    ).toBe("expired"));

  test("expired wins over used up", () =>
    expect(
      inviteStatus(
        {
          ...base,
          expires_at: "2026-12-01T00:00:00Z",
          max_uses: 1,
          times_used: 1,
        },
        now,
      ),
    ).toBe("expired"));

  test("future expiry is active", () =>
    expect(
      inviteStatus({ ...base, expires_at: "2026-12-06T12:00:01Z" }, now),
    ).toBe("active"));

  test("used up", () =>
    expect(inviteStatus({ ...base, max_uses: 2, times_used: 2 }, now)).toBe(
      "used_up",
    ));

  test("below max uses is active", () =>
    expect(inviteStatus({ ...base, max_uses: 2, times_used: 1 }, now)).toBe(
      "active",
    ));

  test("no limits is active", () =>
    expect(inviteStatus(base, now)).toBe("active"));
});

describe("canRevokeInvite", () => {
  test("an active invite can be revoked", () =>
    expect(canRevokeInvite("active")).toBe(true));

  test.each(["revoked", "expired", "used_up"] as const)(
    "a %s invite offers no Revoke",
    (status) => expect(canRevokeInvite(status)).toBe(false),
  );

  test("follows the computed status of an invite", () => {
    expect(canRevokeInvite(inviteStatus(base, now))).toBe(true);
    expect(
      canRevokeInvite(
        inviteStatus({ ...base, max_uses: 1, times_used: 1 }, now),
      ),
    ).toBe(false);
    expect(
      canRevokeInvite(
        inviteStatus({ ...base, expires_at: "2026-12-01T00:00:00Z" }, now),
      ),
    ).toBe(false);
  });
});
