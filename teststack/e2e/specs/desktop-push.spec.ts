import type { Browser, Page } from "@playwright/test";

import { installFakeNative } from "../lib/fakeNative";
import { expect, login, prepareContext, preparePage, test } from "../lib/session";
import { closeAll, newUser, snackbar } from "../lib/social";

// No web push inside the desktop shell (components/client/nativeBridge.ts,
// pushSupported). Electron has no push service, so `pushManager.subscribe` always
// rejects; before the fix the first click after login (NotificationsWorker.tsx,
// tryRequest -> NotificationsController.ts, initNotifications) registered the push
// worker at `<assets dir>/@<user id>/` and then showed this snackbar.
const PUSH_FAILED = "Failed to enable push notifications";

/**
 * Log in as `creds` in a fresh context that allows service workers (the harness
 * blocks them by default), optionally posing as the desktop shell with a granted
 * Notification stub (lib/fakeNative.ts). The account is registered in a separate,
 * default context so registration's request routing is unaffected.
 */
async function loggedIn(
  browser: Browser,
  baseURL: string | undefined,
  name: string,
  opts: { native: boolean },
): Promise<{ page: Page; id: string; creds: { username: string } }> {
  const reg = await newUser(browser, baseURL, name);
  await closeAll([reg.page]);

  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, serviceWorkers: "allow" });
  await prepareContext(context);
  if (opts.native) await installFakeNative(context, { notifications: true });
  else await context.grantPermissions(["notifications"]);
  const page = await context.newPage();
  await preparePage(page);
  await login(page, reg.creds);
  return { page, id: reg.id, creds: reg.creds };
}

/** Scopes of every service worker registration of the page's origin. */
function scopes(page: Page): Promise<string[]> {
  return page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname),
  );
}

/** The first click after the client is ready runs initNotifications. */
async function firstClick(page: Page): Promise<void> {
  await page.mouse.click(640, 400);
}

test("desktop shell: no push registration and no push failure snackbar", async ({ browser, baseURL }) => {
  const { page, id } = await loggedIn(browser, baseURL, "dpush", { native: true });
  try {
    const pushScope = `@${id}/`;
    await firstClick(page);

    // initNotifications ran: it shows (and closes) a sample notification first.
    await expect
      .poll(() =>
        page.evaluate(() =>
          ((window as unknown as { __nativeCalls: { fn: string }[] }).__nativeCalls ?? []).some(
            (c) => c.fn === "Notification",
          ),
        ),
      )
      .toBe(true);

    // The old client registered the worker and failed within a few seconds.
    // Watch for longer than that, sampling throughout.
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      await expect(snackbar(page).filter({ hasText: PUSH_FAILED })).toHaveCount(0);
      expect((await scopes(page)).filter((s) => s.endsWith(pushScope)), "push worker registrations").toEqual([]);
      await page.waitForTimeout(1000);
    }
    await expect(page.getByText(PUSH_FAILED)).toHaveCount(0);
  } finally {
    await closeAll([page]);
  }
});

// Control: a plain browser still tries web push, so the worker gets registered
// under the user's push scope (whether headless Chromium then has a push service
// to subscribe to does not matter here).
test("browser control: the client still registers the push worker", async ({ browser, baseURL }, testInfo) => {
  const { page, id } = await loggedIn(browser, baseURL, "bpush", { native: false });
  try {
    const pushScope = `@${id}/`;
    await firstClick(page);
    await expect
      .poll(async () => (await scopes(page)).some((s) => s.endsWith(pushScope)), { timeout: 30_000 })
      .toBe(true);
    const failed = (await snackbar(page).filter({ hasText: PUSH_FAILED }).count()) > 0;
    testInfo.annotations.push({ type: "push-subscribe", description: failed ? "failed (snackbar shown)" : "no failure snackbar" });
  } finally {
    await closeAll([page]);
  }
});
