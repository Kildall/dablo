import { afterAll, describe, expect, test, vi } from "vitest";

import { buildInvitePayload } from "./registrationInvitePayload";

// A zone with daylight saving time; its own file because the zone is set once
// per test file, before any Date is built
vi.stubEnv("TZ", "America/New_York");
afterAll(() => vi.unstubAllEnvs());

const now = new Date("2026-12-06T12:00:00Z");

const expiry = (expiresAt: string) =>
  buildInvitePayload({ code: "", maxUses: "", expiresAt }, now);

describe("buildInvitePayload across a DST change", () => {
  test("the test zone is in effect", () => {
    expect(new Date(2027, 0, 1).getTimezoneOffset()).toBe(300);
    expect(new Date(2027, 6, 1).getTimezoneOffset()).toBe(240);
  });

  // clocks go forward on 2027-03-14 at 02:00 EST (UTC-5) to 03:00 EDT (UTC-4)
  test("before the spring change the offset is five hours", () =>
    expect(expiry("2027-03-14T01:30")).toEqual({
      ok: true,
      data: { expires_at: "2027-03-14T06:30:00.000Z" },
    }));

  test("after the spring change the offset is four hours", () =>
    expect(expiry("2027-03-14T03:30")).toEqual({
      ok: true,
      data: { expires_at: "2027-03-14T07:30:00.000Z" },
    }));

  // clocks go back on 2027-11-07 at 02:00 EDT to 01:00 EST
  test("the day of the autumn change", () => {
    expect(expiry("2027-11-07T00:30")).toEqual({
      ok: true,
      data: { expires_at: "2027-11-07T04:30:00.000Z" },
    });
    expect(expiry("2027-11-07T03:30")).toEqual({
      ok: true,
      data: { expires_at: "2027-11-07T08:30:00.000Z" },
    });
  });
});
