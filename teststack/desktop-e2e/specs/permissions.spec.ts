import { type ElectronApplication, expect, test } from "@playwright/test";

import { addServer, closeApp, connect, launchApp, selectorWindow } from "../lib/app";
import { type Stub, startStub } from "../lib/stub";

// A fake microphone, so getUserMedia has a device. Not
// --use-fake-ui-for-media-stream: it answers media requests itself, without
// asking the app's permission handler (an embedded frame got the microphone).
const MEDIA_ARGS = ["--use-fake-device-for-media-stream"];

/** Runs a body with stubs and an app that are always cleaned up. */
async function withApp(n: number, body: (stubs: Stub[], app: ElectronApplication) => Promise<void>) {
  const stubs: Stub[] = [];
  let app: ElectronApplication | undefined;
  try {
    for (let i = 0; i < n; i++) stubs.push(await startStub());
    ({ app } = await launchApp({ args: MEDIA_ARGS }));
    await body(stubs, app);
  } finally {
    if (app) await closeApp(app);
    for (const s of stubs) await s.close().catch(() => {});
  }
}

test("own page gets its permissions, other ones are denied", async () => {
  await withApp(1, async ([stub], app) => {
    const sel = await selectorWindow(app);
    await addServer(sel, stub.url);
    const chat = await connect(app, sel, stub);
    expect(await chat.evaluate(() => Notification.permission)).toBe("granted");
    expect(
      await chat.evaluate(async () => {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
        return "ok";
      }),
    ).toBe("ok");
    // the clipboard needs a focused document
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus());
    await chat.bringToFront().catch(() => {});
    await chat.evaluate(() => window.focus());
    expect(
      await chat.evaluate(async () => {
        await navigator.clipboard.writeText("x");
        return "ok";
      }),
    ).toBe("ok");
    expect(await chat.evaluate(async () => (await navigator.permissions.query({ name: "geolocation" })).state)).toBe(
      "denied",
    );
  });
});

test("an embedded frame from another origin gets nothing", async () => {
  await withApp(2, async ([a, b], app) => {
    const sel = await selectorWindow(app);
    await addServer(sel, a.url);
    const chat = await connect(app, sel, a);
    // same-origin navigation, so the navigation lock lets it through
    await chat.goto(`${a.origin}/?embed=${encodeURIComponent(b.origin)}`);
    await chat.waitForFunction(() => (window as unknown as { __frame: unknown }).__frame !== null, undefined, {
      timeout: 20_000,
    });
    const report = await chat.evaluate(
      () => (window as unknown as { __frame: { notification: string; media: string } }).__frame,
    );
    expect(report.notification).toBe("denied");
    expect(report.media).toBe("err:NotAllowedError");
  });
});

test("the selector page gets nothing", async () => {
  await withApp(0, async (_stubs, app) => {
    const sel = await selectorWindow(app);
    expect(await sel.evaluate(() => Notification.permission)).toBe("denied");
  });
});
