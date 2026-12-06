import { expect, login, openAccountMenu, registerUser, test } from "../lib/session";

test("the app loads and reports the upstream version", async ({ page, request }) => {
  const root = await (await request.get("/api/")).json();
  expect(root.revolt).toBe("0.16.5");
  await page.goto("/");
  await expect(page.locator("#root")).not.toBeEmpty();
});

test("a new user can register, log out and log back in", async ({ page }) => {
  const creds = await registerUser(page, "smoke");
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await login(page, creds);
  // The home screen shows the username only inside the account menu.
  await openAccountMenu(page, creds.username);
  await expect(page.getByText(creds.username).first()).toBeVisible();
});
