import type { APIRequestContext } from "@playwright/test";

import { type Credentials, expect, login, newClientPage, registerUser, test, uniqueSuffix } from "../lib/session";
import { adminSession, apiAs, closeAll, dialog, escapeRegExp, inviteOnly, newUser, openSettings, shot, whoAmI } from "../lib/social";

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
const BARE_USER = /^\/api\/users\/[0-9A-HJKMNP-TV-Z]{26}$/i;

// Tasks 10 and 11: the Instance Admin page and registration invites.
// Needs plan 2's server (invite_only=true, /admin/invites) and an admin account:
//   eval "$(teststack/e2e/make-admin.sh)"

/**
 * Skips only when the stack cannot run these scenarios (not invite_only, or no
 * /admin/invites route). On an invite_only stack with the admin variables missing
 * it FAILS with a clear message, so a run that forgot make-admin.sh is not green.
 */
async function requireStack(request: APIRequestContext): Promise<Credentials> {
  test.skip(!(await inviteOnly(request)), "stack is not invite_only (plan 2 / TEST_INVITE_ONLY=true)");
  const token = await adminSession(request); // throws a clear error when E2E_ADMIN_* is unset
  const probe = await request.get("/api/admin/invites", { headers: { "x-session-token": token } });
  test.skip(probe.status() === 404, "/admin/invites is not deployed (plan 2 server image missing)");
  expect(probe.status(), "GET /admin/invites as the admin account").toBe(200);
  // make-admin.sh gives the account the username equal to the email's local part.
  const email = process.env.E2E_ADMIN_EMAIL!;
  return { email, password: process.env.E2E_ADMIN_PASSWORD!, username: email.split("@")[0] };
}

test("a normal user has no Instance Admin and gets NotPrivileged", async ({ browser, baseURL, request }) => {
  await requireStack(request);
  const u = await newUser(browser, baseURL, "adm-normal");
  try {
    await openSettings(u.page, u.creds.username);
    await expect(u.page.getByText("Advanced", { exact: true }).first()).toBeVisible();
    await expect(u.page.getByText("Instance Admin", { exact: true })).toHaveCount(0);
    await expect(u.page.getByText("Registration Invites", { exact: true })).toHaveCount(0);

    const response = await u.page.request.get("/api/admin/invites", {
      headers: { "x-session-token": (await apiAs(u.page)).token },
    });
    expect(response.ok()).toBe(false);
    expect((await response.json()) as { type?: string }).toMatchObject({ type: "NotPrivileged" });
  } finally {
    await closeAll([u.page]);
  }
});

test("admin creates an invite, it is used, then revoked", async ({ browser, baseURL, request }, testInfo) => {
  const admin = await requireStack(request);
  const code = `e2e-inv-${uniqueSuffix()}`;
  const adminPage = await newClientPage(browser, baseURL);
  const pages = [adminPage];
  try {
    await login(adminPage, admin);
    await openSettings(adminPage, admin.username);
    await adminPage.getByText("Registration Invites", { exact: true }).first().click();

    await adminPage.getByRole("button", { name: "Create Invite" }).click();
    const modal = dialog(adminPage, "Create Registration Invite");
    await expect(modal).toBeVisible();
    const input = (name: string) => modal.locator(`mdui-text-field[name="${name}"]`).locator("input");
    await input("code").fill(code);
    await input("maxUses").fill("2");
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    await input("expiresAt").fill(
      `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T12:00`,
    );
    await modal.getByRole("button", { name: "Create", exact: true }).click();
    await expect(modal).toHaveCount(0);

    const row = adminPage.getByRole("row").filter({ hasText: code });
    await expect(row).toBeVisible();
    await expect(row.getByText("Active", { exact: true })).toBeVisible();
    await expect(row.getByText("0 / 2")).toBeVisible();
    await shot(adminPage, testInfo, "admin-invites-created");

    // First use: a fresh client registers with the code and reaches the app (no check-email step, W1).
    const invitee = await newClientPage(browser, baseURL);
    pages.push(invitee);
    const inviteeCreds = await registerUser(invitee, "invitee", { invite: code });
    await expect(invitee).not.toHaveURL(/\/login\/check/);

    // While the admin page loads its table: no user lookup for a non-user creator such as
    // "CLI" and no 429 from the users route (RegistrationInvites.tsx / inviteUsers.ts).
    const badLookups: string[] = [];
    const usersLog: string[] = []; // evidence, attached below
    const lookups: { path: string; status: number }[] = []; // bare /users/<id> responses only
    const t0 = Date.now();
    const stamp = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
    adminPage.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      const id = path.match(/^\/api\/users\/([^/]+)(?:\/|$)/)?.[1];
      if (id) usersLog.push(`${stamp()} >> ${path.replace("/api", "")}`);
      if (id && id !== "@me" && id !== "lookup" && id !== "friend" && !ULID.test(id)) badLookups.push(r.url());
    });
    adminPage.on("response", (r) => {
      const path = new URL(r.url()).pathname;
      if (!path.startsWith("/api/users/")) return;
      usersLog.push(`${stamp()} << ${r.status()} ${path.replace("/api", "")}`);
      if (BARE_USER.test(path)) lookups.push({ path, status: r.status() });
    });
    await adminPage.reload();
    await openSettings(adminPage, admin.username);
    await adminPage.getByText("Registration Invites", { exact: true }).first().click();
    const row2 = adminPage.getByRole("row").filter({ hasText: code });
    await expect(row2.getByText("1 / 2")).toBeVisible();
    // The server records the claim for exactly this user ...
    const inviteeId = (await whoAmI(invitee)).id;
    const listed = await (
      await request.get("/api/admin/invites", { headers: { "x-session-token": await adminSession(request) } })
    ).json();
    expect(
      (listed as { code: string; claims: { user_id: string }[] }[]).find((i) => i.code === code)?.claims.map((c) => c.user_id),
    ).toEqual([inviteeId]);
    // ... and the page shows the name under Claimed by.
    // The page paces its lookups under the users rate limit (about 15 per 10 s), so a long
    // invite list can take 20-30 s to resolve every name.
    await expect(row2).toContainText(inviteeCreds.username, { timeout: 45_000 });

    // make-admin.sh created one invite with the server CLI (created_by "CLI"), whose code is
    // the admin's username: its Created by cell shows the creator text, not "Unknown User".
    const cliRow = adminPage.getByRole("row").filter({ hasText: new RegExp(`^${escapeRegExp(admin.username)}content_copy`) });
    await expect(cliRow).toContainText("CLI", { timeout: 45_000 });
    await expect(adminPage.getByText("Unknown User")).toHaveCount(0);
    await adminPage.waitForTimeout(1500); // let the queued user fetches finish
    expect(badLookups, "lookups of non-user ids").toEqual([]);
    await testInfo.attach("users-requests", { body: usersLog.join("\n"), contentType: "text/plain" });
    // The page's lookups share the users route's bucket (20 per 10 s) with the app's own
    // avatar/profile requests, so a 429 can happen on a long invite list; the page then
    // pauses for retry_after and asks again. That must recover: every bare /users/<id>
    // lookup that got a 429 later gets a 200, and no row this test created shows a raw 26-character id.
    testInfo.annotations.push({
      type: "users-429-count",
      description: String(lookups.filter((l) => l.status === 429).length),
    });
    await expect
      .poll(
        () =>
          [...new Set(lookups.filter((l) => l.status === 429).map((l) => l.path))].filter(
            (path) => !lookups.some((l) => l.path === path && l.status === 200),
          ),
        { message: "lookups that got a 429 and never a 200\n" + usersLog.join("\n"), timeout: 45_000 },
      )
      .toEqual([]);
    const rawId = /\b[0-9A-HJKMNP-TV-Z]{26}\b/;
    for (const created of [row2, cliRow]) await expect(created).not.toContainText(rawId);
    await expect(adminPage.getByText("Unknown User")).toHaveCount(0);

    await row2.getByRole("button", { name: "Revoke Invite" }).click();
    // Revoking asks first, naming the code; Cancel leaves the invite alone.
    const confirm = dialog(adminPage, `Revoke invite ${code}?`);
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(row2.getByText("Active", { exact: true })).toBeVisible();

    await row2.getByRole("button", { name: "Revoke Invite" }).click();
    await dialog(adminPage, `Revoke invite ${code}?`).getByRole("button", { name: "Revoke", exact: true }).click();
    await expect(row2.getByText("Revoked", { exact: true })).toBeVisible();
    await expect(row2).toBeVisible();
    // A revoked invite offers no Revoke any more.
    await expect(row2.getByRole("button", { name: "Revoke Invite" })).toHaveCount(0);
    await shot(adminPage, testInfo, "admin-invites-revoked");

    // A revoked code no longer registers anyone.
    const late = await newClientPage(browser, baseURL);
    pages.push(late);
    const field = (name: string) => late.locator(`mdui-text-field[name="${name}"]`).locator("input").first();
    await late.goto("/login/create");
    await field("email").fill(`e2e-late-${uniqueSuffix()}@example.invalid`);
    await field("new-password").fill(`E2e-${uniqueSuffix()}-${Math.random().toString(36).slice(2, 10)}`);
    await field("invite").fill(code);
    await late.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(late.getByText("This invite code is invalid, expired or has no uses left.")).toBeVisible();
    await expect(late).toHaveURL(/\/login\/create/);
  } finally {
    await closeAll(pages);
  }
});

test("bad input is caught before the server", async ({ browser, baseURL, request }) => {
  const admin = await requireStack(request);
  const page = await newClientPage(browser, baseURL);
  try {
    await login(page, admin);
    await openSettings(page, admin.username);
    await page.getByText("Registration Invites", { exact: true }).first().click();

    const posts: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().includes("/admin/invites")) posts.push(r.url());
    });

    await page.getByRole("button", { name: "Create Invite" }).click();
    const modal = dialog(page, "Create Registration Invite");
    const input = (name: string) => modal.locator(`mdui-text-field[name="${name}"]`).locator("input");

    await input("code").fill("a!");
    await modal.getByRole("button", { name: "Create", exact: true }).click();
    await expect(modal.getByRole("alert").filter({ hasText: "Use 3-64 letters, numbers, hyphens or underscores." })).toBeVisible();

    await input("code").fill("");
    await input("maxUses").fill("0");
    await modal.getByRole("button", { name: "Create", exact: true }).click();
    await expect(modal.getByRole("alert").filter({ hasText: "Max uses must be a whole number of at least 1." })).toBeVisible();

    expect(posts).toHaveLength(0);
  } finally {
    await closeAll([page]);
  }
});
