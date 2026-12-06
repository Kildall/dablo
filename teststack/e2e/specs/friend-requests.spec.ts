import { expect, test } from "../lib/session";
import type { NativeCall } from "../lib/fakeNative";
import {
  apiAs,
  closeAll,
  railTab,
  makeFriends,
  newUser,
  relationshipTo,
  shot,
  snackbar,
  waitForSettingPersisted,
  whoAmI,
} from "../lib/social";

// Tasks 4 (two-button snackbar), 5 (friend request notifications), 8 (empty state, Message quick action).

test("incoming request toast: Accept makes them friends", async ({ browser, baseURL }, testInfo) => {
  const a = await newUser(browser, baseURL, "req-a");
  const b = await newUser(browser, baseURL, "req-b", { native: true });
  try {
    await (await apiAs(a.page)).post("/users/friend", { username: `${b.creds.username}#${b.tag}` });

    const toast = snackbar(b.page);
    await expect(toast).toContainText(`${a.creds.username} sent you a friend request`, { timeout: 30_000 });
    const accept = toast.getByRole("button", { name: "Accept", exact: true });
    const reject = toast.getByRole("button", { name: "Reject", exact: true });
    await expect(accept).toBeVisible();
    await expect(reject).toBeVisible();
    await b.page.waitForTimeout(500); // let the enter animation settle before photographing
    await shot(toast, testInfo, "toast-two-buttons");
    await shot(b.page, testInfo, "toast-two-buttons-page");

    await accept.click();
    await expect
      .poll(() => relationshipTo(b.page, a.id), { timeout: 15_000 })
      .toBe("Friend");

    const accepted = snackbar(a.page);
    await expect(accepted).toContainText(`${b.creds.username} accepted your friend request`, { timeout: 30_000 });
    await shot(accepted, testInfo, "toast-accepted");
    await accepted.getByRole("button", { name: "Message", exact: true }).click();
    await expect(a.page).toHaveURL(/\/channel\//);
  } finally {
    await closeAll([a.page, b.page]);
  }
});

test("Reject declines the request", async ({ browser, baseURL }) => {
  const c = await newUser(browser, baseURL, "rej-c");
  const b = await newUser(browser, baseURL, "rej-b");
  try {
    await (await apiAs(c.page)).post("/users/friend", { username: `${b.creds.username}#${b.tag}` });

    const toast = snackbar(b.page);
    await expect(toast).toContainText(`${c.creds.username} sent you a friend request`, { timeout: 30_000 });
    // Keyboard activation (Enter on the focused button), once.
    const reject = toast.getByRole("button", { name: "Reject", exact: true });
    await reject.focus();
    await b.page.keyboard.press("Enter");

    await expect
      .poll(() => relationshipTo(b.page, c.id), { timeout: 15_000 })
      .toBe("None");
    // ... and the sender no longer has an outgoing request to B.
    await expect
      .poll(() => relationshipTo(c.page, b.id), { timeout: 15_000 })
      .not.toBe("Outgoing");

    await railTab(b.page, "pending").click();
    await expect(b.page.getByText("Incoming – 0")).toBeVisible();
    await expect(b.page.getByText("Outgoing – 0")).toBeVisible();
    await expect(b.page.getByRole("listitem")).toHaveCount(0);
  } finally {
    await closeAll([c.page, b.page]);
  }
});

test("badge counts the request and drops after accepting; frame flashes and stops", async ({
  browser,
  baseURL,
}) => {
  const a = await newUser(browser, baseURL, "badge-a");
  const b = await newUser(browser, baseURL, "badge-b", { native: true, notifications: true });
  const calls = () => b.page.evaluate(() => (window as unknown as { __nativeCalls: NativeCall[] }).__nativeCalls);
  try {
    // The flash follows the desktop-notifications setting, like the OS notification
    // (shouldAlertDesktop). The client turns it on at the first click after load
    // (NotificationsWorker.tsx tryRequest); the fake Notification grants permission.
    await expect(async () => {
      await railTab(b.page, "online").click();
      await waitForSettingPersisted(b.page, b.id, "notifications:desktop", "allowed");
    }).toPass({ timeout: 45_000 });

    await (await apiAs(a.page)).post("/users/friend", { username: `${b.creds.username}#${b.tag}` });

    await expect
      .poll(async () => (await calls()).some((c) => c.fn === "setBadgeCount" && (c.args[0] as number) >= 1), {
        timeout: 30_000,
      })
      .toBe(true);
    await expect
      .poll(async () => (await calls()).some((c) => c.fn === "flashFrame" && c.args[0] === true))
      .toBe(true);
    // ... and the OS notification went out under the same gate.
    await expect
      .poll(async () => (await calls()).some((c) => c.fn === "Notification" && c.args[0] === "Friend request"))
      .toBe(true);

    await snackbar(b.page).getByRole("button", { name: "Accept", exact: true }).click();
    await expect
      .poll(
        async () => {
          const badge = (await calls()).filter((c) => c.fn === "setBadgeCount");
          const first = badge.findIndex((c) => (c.args[0] as number) >= 1);
          return first >= 0 && badge.slice(first).some((c) => c.args[0] === 0);
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    // A NEW flashFrame(false) must follow the focus event (not one from earlier).
    const before = (await calls()).length;
    await b.page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect
      .poll(async () => (await calls()).slice(before).some((c) => c.fn === "flashFrame" && c.args[0] === false))
      .toBe(true);
  } finally {
    await closeAll([a.page, b.page]);
  }
});

test("no toast for a request I sent", async ({ browser, baseURL }) => {
  const a = await newUser(browser, baseURL, "own-a");
  const d = await newUser(browser, baseURL, "own-d");
  try {
    await (await apiAs(a.page)).post("/users/friend", { username: `${d.creds.username}#${d.tag}` });

    // Wait until A's client has processed its own outgoing request ...
    await railTab(a.page, "pending").click();
    await expect(a.page.getByText("Outgoing – 1")).toBeVisible({ timeout: 30_000 });
    // ... and still no "sent you a friend request" snackbar.
    await a.page.waitForTimeout(2000);
    await expect(snackbar(a.page).filter({ hasText: "sent you a friend request" })).toHaveCount(0);
  } finally {
    await closeAll([a.page, d.page]);
  }
});

test("a new user sees the empty state with Add Friend", async ({ browser, baseURL }, testInfo) => {
  const u = await newUser(browser, baseURL, "empty");
  try {
    await expect(u.page).toHaveURL(/\/friends$/);
    await expect(u.page.getByText("Your friends list is empty")).toBeVisible();
    await shot(u.page, testInfo, "friends-empty-state");
    await u.page.getByRole("button", { name: "Add Friend", exact: true }).click();
    await expect(u.page.locator("div.dialog").filter({ hasText: "Add a new friend" })).toBeVisible();
  } finally {
    await closeAll([u.page]);
  }
});

test("Message quick action opens the DM", async ({ browser, baseURL }, testInfo) => {
  const a = await newUser(browser, baseURL, "msg-a");
  const b = await newUser(browser, baseURL, "msg-b");
  try {
    await makeFriends(a.page, b.page);
    const me = await whoAmI(a.page);
    expect(me.id).toBe(a.id);

    await railTab(a.page, "all").click();
    const row = a.page.getByRole("listitem").filter({ hasText: b.creds.username });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.hover();

    // The quick action lives next to the row's link inside the same entry wrapper.
    const entry = row.locator("xpath=..");
    const message = entry.getByRole("button", { name: "Message", exact: true });
    await expect(message).toBeVisible();
    await expect(a.page.getByRole("button", { name: /^(Call|Start voice call)$/ })).toHaveCount(0);

    // The quick action sits vertically centred on the row.
    const rowBox = (await entry.boundingBox())!;
    const buttonBox = (await message.boundingBox())!;
    const delta = Math.abs(rowBox.y + rowBox.height / 2 - (buttonBox.y + buttonBox.height / 2));
    expect(delta, `Message button centre is ${delta}px off the row centre`).toBeLessThanOrEqual(4);
    await shot(a.page, testInfo, "friend-row-message-hover");

    await message.click();
    await expect(a.page).toHaveURL(/\/channel\//);
  } finally {
    await closeAll([a.page, b.page]);
  }
});
