import type { Page } from "@playwright/test";

import {
  expect,
  fillSignupForm,
  isSignupRequest,
  newClientPage,
  openAccountMenu,
  registerUser,
  strongPassword,
  submitSignup,
  test,
  uniqueEmail,
} from "../lib/session";

// Registration invites end to end. Needs the stack deployed with
// TEST_INVITE_ONLY=true and fresh codes from teststack/invites-prepare.sh:
//   eval "$(teststack/invites-prepare.sh)" && teststack/e2e/run.sh --project=chromium specs/invites.spec.ts
// A run uses up E2E_INVITE_ONCE, so prepare again before the next run.
// The tests assert the API's error type, not UI copy (readable invite errors are plan 4).

const VALID = process.env.E2E_INVITE_VALID;
const ONCE = process.env.E2E_INVITE_ONCE;
const EXPIRED = process.env.E2E_INVITE_EXPIRED;
const REVOKED = process.env.E2E_INVITE_REVOKED;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ playwright }, testInfo) => {
  const missing = Object.entries({
    E2E_INVITE_VALID: VALID,
    E2E_INVITE_ONCE: ONCE,
    E2E_INVITE_EXPIRED: EXPIRED,
    E2E_INVITE_REVOKED: REVOKED,
  })
    .filter(([, value]) => !value)
    .map(([name]) => name);
  test.skip(missing.length > 0, `missing ${missing.join(", ")}: eval "$(teststack/invites-prepare.sh)" first`);

  const api = await playwright.request.newContext({
    baseURL: testInfo.project.use.baseURL,
    ignoreHTTPSErrors: true,
  });
  try {
    const root = await (await api.get("/api/")).json();
    test.skip(
      root?.features?.invite_only !== true,
      "features.invite_only is not true: deploy with TEST_INVITE_ONLY=true teststack/deploy.sh",
    );
  } finally {
    await api.dispose();
  }
});

/** After a rejected sign-up the client is still on the form, not in onboarding. */
async function expectStillOnSignupForm(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: "Create account", exact: true })).toBeVisible();
  await expect(page.getByText("Choose a username", { exact: true })).toHaveCount(0);
}

/**
 * After a sign-up the server rejected, the form shows the error at its end: an
 * ErrorContainer whose "error" symbol precedes the message (Form.tsx:316-326). At
 * 1280x720 that is below the fold (after "Back"), so it is scrolled into view for the
 * end-of-test screenshot. The message text itself is not asserted (readable invite
 * errors are plan 4; upstream shows "Uncaught Stoat error: InvalidInvite").
 */
async function expectSignupErrorShown(page: Page): Promise<void> {
  const symbol = page.locator("form").getByText("error", { exact: true });
  await expect(symbol).toBeVisible();
  await symbol.scrollIntoViewIfNeeded();
  await expectStillOnSignupForm(page);
}

test("registration with a valid invite succeeds", async ({ page }) => {
  const creds = await registerUser(page, "inv", { invite: VALID });
  // The home screen shows the username only inside the account menu.
  await openAccountMenu(page, creds.username);
  await expect(page.getByText(creds.username).first()).toBeVisible();
});

// The form renders the invite field as required under invite_only and sends nothing
// while it is empty (components/auth/src/flows/Form.tsx:279-289), so the server's
// MissingInvite is reached by the same request the client would send without one.
test("registration without an invite fails with MissingInvite", async ({ page }) => {
  const email = uniqueEmail();
  const password = strongPassword();

  await fillSignupForm(page, { email, password });
  await expect(page.locator('mdui-text-field[name="invite"]')).toBeVisible();
  const [sent] = await Promise.all([
    page.waitForRequest(isSignupRequest, { timeout: 5_000 }).then(
      () => true,
      () => false,
    ),
    page.getByRole("button", { name: "Create account", exact: true }).click(),
  ]);
  expect(sent, "the form must not send a sign-up without an invite").toBe(false);
  await expectStillOnSignupForm(page);

  const response = await page.request.post("/api/auth/account/create", { data: { email, password } });
  const body = (await response.json().catch(() => null)) as { type?: string } | null;
  expect({ status: response.status(), type: body?.type }).toEqual({ status: 400, type: "MissingInvite" });
});

for (const [name, invite] of [
  ["with an expired invite", EXPIRED],
  ["with a revoked invite", REVOKED],
] as const) {
  test(`registration ${name} fails with InvalidInvite`, async ({ page }) => {
    const r = await submitSignup(page, { email: uniqueEmail(), password: strongPassword(), invite });
    expect(r).toEqual({ status: 400, type: "InvalidInvite" });
    await expectSignupErrorShown(page);
  });
}

test("two simultaneous sign-ups on a one-use invite: exactly one succeeds", async ({ browser, baseURL }, testInfo) => {
  const pages = [await newClientPage(browser, baseURL), await newClientPage(browser, baseURL)];
  try {
    const results = await Promise.all(
      pages.map((p) => submitSignup(p, { email: uniqueEmail(), password: strongPassword(), invite: ONCE })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([204, 400]);
    expect(results.find((r) => r.status === 400)?.type).toBe("InvalidInvite");
    // Let both clients settle before the screenshots: the loser shows the error, the
    // winner logs in and reaches onboarding (FlowCreate.tsx:88-90).
    await expectSignupErrorShown(pages[results.findIndex((r) => r.status === 400)]);
    await expect(
      pages[results.findIndex((r) => r.status === 204)].getByText("Choose a username", { exact: true }),
    ).toBeVisible({ timeout: 60_000 });
  } finally {
    for (const [i, p] of pages.entries()) {
      const label = `client-${"ab"[i]}`;
      const path = testInfo.outputPath(`${label}.png`);
      const shot = await p.screenshot({ path }).then(
        () => true,
        () => false,
      );
      if (shot) await testInfo.attach(label, { path, contentType: "image/png" });
      await p.context().close();
    }
  }
});

test("the used one-use invite is now exhausted", async ({ page }) => {
  expect(await submitSignup(page, { email: uniqueEmail(), password: strongPassword(), invite: ONCE })).toEqual({
    status: 400,
    type: "InvalidInvite",
  });
  await expectSignupErrorShown(page);
});
