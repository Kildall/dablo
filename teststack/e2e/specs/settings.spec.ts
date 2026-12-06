import { expect, test } from "../lib/session";
import { clickCheckbox, closeAll, closeSettings, newUser, openSettings, shot } from "../lib/social";

// Task 12: settings sidebar, compact mode in Appearance.

test("sidebar is upstream's minus Donate", async ({ browser, baseURL }, testInfo) => {
  const u = await newUser(browser, baseURL, "set");
  try {
    await openSettings(u.page, u.creds.username);
    for (const name of ["My Bots", "Feedback", "Advanced", "Source Code"]) {
      await expect(u.page.getByText(name, { exact: true }).first()).toBeVisible();
    }
    await expect(u.page.getByText("Donate", { exact: true })).toHaveCount(0);
    await expect(u.page.getByText("Subscriptions", { exact: true })).toHaveCount(0);
    await expect(u.page.getByText("Instance Admin", { exact: true })).toHaveCount(0);
    await shot(u.page, testInfo, "settings-sidebar");
  } finally {
    await closeAll([u.page]);
  }
});

test("compact mode lives in Appearance and persists", async ({ browser, baseURL }) => {
  const u = await newUser(browser, baseURL, "compact");
  try {
    await openSettings(u.page, u.creds.username);
    await u.page.getByText("Appearance", { exact: true }).first().click();
    const compact = u.page.getByRole("checkbox", { name: "Compact mode" });
    await expect(compact).toBeVisible();
    await expect(compact).not.toBeChecked();
    await clickCheckbox(u.page, "Compact mode");
    await expect(compact).toBeChecked();

    await closeSettings(u.page);
    await expect(u.page.getByText("Appearance", { exact: true })).toHaveCount(0);
    await openSettings(u.page, u.creds.username);
    await u.page.getByText("Appearance", { exact: true }).first().click();
    await expect(u.page.getByRole("checkbox", { name: "Compact mode" })).toBeChecked();

    await u.page.getByText("Advanced", { exact: true }).first().click();
    await expect(u.page.getByRole("checkbox", { name: "Show 'copy ID' in context menus" })).toBeVisible();
    await expect(u.page.getByText("Compact mode")).toHaveCount(0);
    await expect(u.page.getByText(/admin panel/i)).toHaveCount(0);
  } finally {
    await closeAll([u.page]);
  }
});
