import { expect, test } from "../lib/session";
import { inviteOnly } from "../lib/social";

// Task 11: registration errors are translated. Needs plan 2's invite_only sign-up.

test("sign-up without an invite shows the translated MissingInvite message", async ({ page, request }) => {
  test.skip(!(await inviteOnly(request)), "stack is not invite_only (plan 2 / TEST_INVITE_ONLY=true)");

  const field = (name: string) => page.locator(`mdui-text-field[name="${name}"]`).locator("input").first();
  const suffix = Date.now().toString(36);
  await page.goto("/login/create");
  await field("email").fill(`e2e-noinvite-${suffix}@example.invalid`);
  await field("new-password").fill(`E2e-${suffix}-${Math.random().toString(36).slice(2, 10)}`);
  await page.getByRole("button", { name: "Create account", exact: true }).click();

  await expect(page.getByText("An invite code is required to sign up.")).toBeVisible();
  await expect(page.getByText("Uncaught Stoat error")).toHaveCount(0);
});
