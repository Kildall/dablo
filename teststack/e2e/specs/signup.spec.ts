import { expect, test } from "../lib/session";
import { inviteOnly } from "../lib/social";

// Task 11: registration errors are translated. Needs plan 2's invite_only sign-up.

test("sign-up without a usable invite shows the translated MissingInvite message", async ({ page, request }) => {
  test.skip(!(await inviteOnly(request)), "stack is not invite_only (plan 2 / TEST_INVITE_ONLY=true)");

  const field = (name: string) => page.locator(`mdui-text-field[name="${name}"]`).locator("input").first();
  const suffix = Date.now().toString(36);
  await page.goto("/login/create");
  await field("email").fill(`e2e-noinvite-${suffix}@example.invalid`);
  await field("new-password").fill(`E2e-${suffix}-${Math.random().toString(36).slice(2, 10)}`);
  // A truly empty invite field is stopped by the browser's own "Please fill out this
  // field" validation (the field is required), so the request never leaves the page.
  // Whitespace passes that check and the server trims it to "no invite": MissingInvite.
  await field("invite").fill("   ");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByText("An invite code is required to sign up.").scrollIntoViewIfNeeded();

  await expect(page.getByText("An invite code is required to sign up.")).toBeVisible();
  // The brand layer renames the product in this message (components/i18n/errors.tsx).
  await expect(page.getByText(/Uncaught (Stoat|Dablo) error/)).toHaveCount(0);
});
