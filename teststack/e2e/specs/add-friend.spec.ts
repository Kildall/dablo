import { expect, test } from "../lib/session";
import { apiAs, closeAll, dialog, escapeRegExp, lookupDeployed, newUser, relationshipTo, shot } from "../lib/social";

// Task 6: live preview in the Add Friend dialog. Needs plan 2's GET /users/lookup.

async function openAddFriend(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Add Friend", exact: true }).click();
  const d = dialog(page, "Add a new friend");
  await expect(d).toBeVisible();
  return d;
}

const nameField = (d: import("@playwright/test").Locator) => d.locator('mdui-text-field[name="username"]').locator("input");
const tagField = (d: import("@playwright/test").Locator) => d.locator('mdui-text-field[name="discriminator"]').locator("input");

test("preview shows the right user only once the tag is complete", async ({ browser, baseURL }, testInfo) => {
  const a = await newUser(browser, baseURL, "af-a");
  const b = await newUser(browser, baseURL, "af-b");
  try {
    test.skip(!(await lookupDeployed(a.page)), "plan 2 lookup endpoint not deployed");

    const lookups: string[] = [];
    a.page.on("request", (request) => {
      if (request.url().includes("/users/lookup")) lookups.push(request.url());
    });

    const d = await openAddFriend(a.page);
    await nameField(d).fill(b.creds.username);
    await tagField(d).fill(b.tag.slice(0, 2));
    await a.page.waitForTimeout(1000);
    expect(lookups).toHaveLength(0);
    await expect(d.getByText(new RegExp(`${escapeRegExp(b.creds.username)}#`))).toHaveCount(0);

    await tagField(d).fill(b.tag);
    await expect.poll(() => lookups.length, { timeout: 3000 }).toBe(1);
    await expect(d.getByText(`${b.creds.username}#${b.tag}`)).toBeVisible();
    await a.page.waitForTimeout(1000);
    expect(lookups).toHaveLength(1);
    await shot(a.page, testInfo, "add-friend-preview");
  } finally {
    await closeAll([a.page, b.page]);
  }
});

test("unknown name shows not found", async ({ browser, baseURL }, testInfo) => {
  const a = await newUser(browser, baseURL, "af-nf");
  try {
    test.skip(!(await lookupDeployed(a.page)), "plan 2 lookup endpoint not deployed");

    const d = await openAddFriend(a.page);
    await nameField(d).fill(`nobody-${Date.now().toString(36)}`);
    await tagField(d).fill("0000");
    await expect(d.getByText("No user with that name and tag.")).toBeVisible({ timeout: 10_000 });
    await shot(a.page, testInfo, "add-friend-not-found");
  } finally {
    await closeAll([a.page]);
  }
});

test("Send Request still submits as upstream", async ({ browser, baseURL }) => {
  const a = await newUser(browser, baseURL, "af-send-a");
  const b = await newUser(browser, baseURL, "af-send-b");
  try {
    test.skip(!(await lookupDeployed(a.page)), "plan 2 lookup endpoint not deployed");

    const d = await openAddFriend(a.page);
    await nameField(d).fill(b.creds.username);
    await tagField(d).fill(b.tag);
    await expect(d.getByText(`${b.creds.username}#${b.tag}`)).toBeVisible({ timeout: 10_000 });
    await d.getByRole("button", { name: "Send Request", exact: true }).click();
    await expect(d).toHaveCount(0);

    await expect.poll(() => relationshipTo(b.page, a.id), { timeout: 15_000 }).toBe("Incoming");
    expect((await (await apiAs(a.page)).get<{ relationship: string }>(`/users/${b.id}`)).relationship).toBe(
      "Outgoing",
    );
  } finally {
    await closeAll([a.page, b.page]);
  }
});
