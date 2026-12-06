import { type ElectronApplication, expect, test } from "@playwright/test";

import { closeApp, launchApp, openedExternal, stubOpenExternal, waitForReload, windowAt } from "../lib/app";
import { startStub } from "../lib/stub";

test("--force-server loads that server with the native bridge", async () => {
  const stub = await startStub();
  let app: ElectronApplication | undefined;
  try {
    ({ app } = await launchApp({ args: [`--force-server=${stub.url}`] }));
    const page = await windowAt(app, new RegExp("^" + stub.origin));
    await waitForReload(page, stub);
    await expect(page).toHaveTitle(/stub chat/);
    const keys = await page.evaluate(() => Object.keys((window as any).native));
    for (const k of [
      "versions",
      "minimise",
      "maximise",
      "close",
      "setBadgeCount",
      "onceScreenPicker",
      "screenPickerCallback",
    ]) {
      expect(keys).toContain(k);
    }
    expect(await page.evaluate(() => (window as any).native.versions.desktop())).toBe(
      process.env.DESKTOP_EXPECT_VERSION,
    );
  } finally {
    if (app) await closeApp(app);
    await stub.close();
  }
});

test("links to other sites open outside the app, not in it", async () => {
  const stub = await startStub();
  let app: ElectronApplication | undefined;
  try {
    ({ app } = await launchApp({ args: [`--force-server=${stub.url}`] }));
    const page = await windowAt(app, new RegExp("^" + stub.origin));
    await waitForReload(page, stub);
    await stubOpenExternal(app);

    // window.open goes to shell.openExternal (from a click, like a real link)
    await page.evaluate(() => {
      const b = document.createElement("button");
      b.id = "pop";
      b.textContent = "pop";
      b.onclick = () => {
        window.open("https://example.invalid/");
      };
      document.body.append(b);
    });
    await page.click("#pop");
    await expect.poll(() => openedExternal(app)).toEqual(["https://example.invalid/"]);

    // a plain link is not followed inside the app
    // noWaitAfter: the app cancels the navigation, and Playwright would wait for it
    await page.click("#away", { noWaitAfter: true });
    await page.waitForTimeout(1000);
    expect(app.windows().length).toBe(1);
    expect(page.url().startsWith(stub.origin)).toBe(true);
    expect(await openedExternal(app)).toEqual(["https://example.invalid/"]);

    // only web and mail links leave the app, and a burst is capped (5 per 10 s)
    await page.evaluate(() => {
      const b = document.createElement("button");
      b.id = "burst";
      b.textContent = "burst";
      b.onclick = () => {
        window.open("file:///etc/passwd");
        window.open("smb://example.invalid/share");
        for (let i = 0; i < 10; i++) window.open("https://example.invalid/" + i);
      };
      document.body.append(b);
    });
    await page.click("#burst");
    await expect.poll(async () => (await openedExternal(app)).length).toBe(5);
    await page.waitForTimeout(1000);
    const opened = await openedExternal(app);
    expect(opened).toHaveLength(5);
    expect(opened.every((u) => u.startsWith("https://example.invalid/"))).toBe(true);
    expect(app.windows().length).toBe(1);
  } finally {
    if (app) await closeApp(app);
    await stub.close();
  }
});
