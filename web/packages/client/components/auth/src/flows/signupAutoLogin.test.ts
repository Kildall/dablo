import { describe, expect, test } from "vitest";

import {
  isCancelledLogin,
  isUnverifiedAccount,
  shouldAutoLogin,
} from "./signupAutoLogin";

describe("shouldAutoLogin", () => {
  test.each([
    [false, false, undefined, true],
    [false, true, "abc", true],
    [true, true, "abc", true],
    [true, true, "  ", false],
    [true, true, undefined, false],
    [true, false, "abc", false],
  ])(
    "email=%s inviteOnly=%s invite=%s -> %s",
    (emailVerification, inviteOnly, invite, want) =>
      expect(shouldAutoLogin({ emailVerification, inviteOnly, invite })).toBe(
        want,
      ),
  );
});

describe("isCancelledLogin", () => {
  test("cancelled MFA is recognised", () => {
    expect(isCancelledLogin("Cancelled")).toBe(true);
    expect(isCancelledLogin({ type: "InvalidCredentials" })).toBe(false);
  });
});

describe("isUnverifiedAccount", () => {
  test("unverified in both shapes", () => {
    expect(isUnverifiedAccount({ type: "UnverifiedAccount" })).toBe(true);
    expect(isUnverifiedAccount('{"type":"UnverifiedAccount"}')).toBe(true);
    expect(isUnverifiedAccount({ type: "InvalidInvite" })).toBe(false);
    expect(isUnverifiedAccount("not json")).toBe(false);
    expect(isUnverifiedAccount(undefined)).toBe(false);
  });
});
