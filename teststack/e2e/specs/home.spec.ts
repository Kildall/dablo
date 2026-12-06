import { createServerWithVoiceChannel, expect, login, newClientPage, test } from "../lib/session";
import { closeAll, registerFresh, shot } from "../lib/social";

// Task 7: /friends is home.

test("a fresh login lands on /friends", async ({ page }) => {
  const creds = await registerFresh(page, "home");
  await login(page, creds);
  await expect(page).toHaveURL(/\/friends$/);
});

test("a deep link survives login", async ({ page, browser, baseURL }) => {
  const creds = await registerFresh(page, "deep");
  const { serverId } = await createServerWithVoiceChannel(page, "deep");

  // A signed-out client opens the deep link and is sent to /login ...
  const fresh = await newClientPage(browser, baseURL);
  try {
    await fresh.goto(`/server/${serverId}`);
    await expect(fresh).toHaveURL(/\/login/);
    // ... and logs in on the page it was redirected to (not via lib/session login(),
    // which navigates to /login itself and would drop the remembered path).
    const form = fresh.locator("form").filter({ has: fresh.locator('mdui-text-field[name="email"]') });
    await form.locator('mdui-text-field[name="email"]').locator("input").fill(creds.email);
    await form.locator('mdui-text-field[name="password"]').locator("input").fill(creds.password);
    await form.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(fresh).toHaveURL(new RegExp(`/server/${serverId}`), { timeout: 60_000 });
  } finally {
    await closeAll([fresh]);
  }
});

test("the rail Home button opens /friends", async ({ page }, testInfo) => {
  await registerFresh(page, "rail");
  const { serverId } = await createServerWithVoiceChannel(page, "rail");
  await page.goto(`/server/${serverId}`);
  await expect(page).toHaveURL(new RegExp(`/server/${serverId}`));

  // Tooltip content becomes the aria-label (components/ui/directives/floating.ts:232-235).
  const home = page.getByRole("link", { name: /^(Home|You have \d+ pending friend requests\.)$/ }).first();
  await home.click();
  await expect(page).toHaveURL(/\/friends$/);

  await page.goto("/app");
  await expect(page).toHaveURL(/\/friends$/);
  await shot(page, testInfo, "friends-home");
});

// W7: is the initial loading screen visibly off-centre? Hold the app bundle back
// so the loading screen stays up long enough to photograph; no assertion on the
// layout, the screenshot is reviewed by eye.
test("initial loading screen (screenshot for review)", async ({ browser, baseURL }, testInfo) => {
  // Non-gating capture: it asserts only that the app boots, the picture is for a human.
  testInfo.annotations.push({ type: "non-gating", description: "W7 loading screen screenshot for manual review" });
  const page = await newClientPage(browser, baseURL);
  try {
    await page.route("**/assets/*.js", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      await route.continue().catch(() => undefined); // already handled once the route is removed
    });
    await page.goto("/", { waitUntil: "commit" });
    await page.waitForTimeout(1500);
    await shot(page, testInfo, "loading-screen");
    await page.unroute("**/assets/*.js");
    await expect(page.locator("#root")).not.toBeEmpty({ timeout: 30_000 });
  } finally {
    await closeAll([page]);
  }
});
