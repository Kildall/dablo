import { type ElectronApplication, expect, type Page, test } from "@playwright/test";

import { addServer, closeApp, connect, launchApp, selectorWindow } from "../lib/app";
import { type Stub, startStub } from "../lib/stub";

type Native = {
  flashFrame(flash?: boolean): void;
  setBadgeCount(count: number): void;
  [key: string]: unknown;
};
type Flash = { __flash?: boolean[]; __errors?: string[] };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs a body with a stub and an app connected to it; always cleaned up. */
async function withChat(body: (app: ElectronApplication, chat: Page) => Promise<void>) {
  let stub: Stub | undefined;
  let app: ElectronApplication | undefined;
  try {
    stub = await startStub();
    ({ app } = await launchApp());
    const sel = await selectorWindow(app);
    await addServer(sel, stub.url);
    const chat = await connect(app, sel, stub);
    // record every flashFrame call and every uncaught main-process error
    await app.evaluate(({ BrowserWindow }) => {
      const g = globalThis as unknown as Flash;
      g.__flash = [];
      g.__errors = [];
      process.on("uncaughtException", (err) => g.__errors?.push(String(err)));
      (BrowserWindow.prototype as unknown as { flashFrame: (flash: boolean) => void }).flashFrame = (flash) => {
        g.__flash?.push(flash);
      };
    });
    await body(app, chat);
  } finally {
    if (app) await closeApp(app);
    await stub?.close().catch(() => {});
  }
}

const flashed = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as Flash).__flash ?? []);
const errors = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as Flash).__errors ?? []);
const resetFlash = (app: ElectronApplication) =>
  app.evaluate(() => {
    (globalThis as unknown as Flash).__flash = [];
  });
const call = (chat: Page, fn: (n: Native) => void) =>
  chat.evaluate(`(${fn.toString()})(window.native)`).then(() => undefined);

test("flashFrame(false) always stops", async () => {
  await withChat(async (app, chat) => {
    await resetFlash(app);
    await call(chat, (n) => n.flashFrame(false));
    await expect.poll(async () => (await flashed(app)).at(-1)).toBe(false);
  });
});

test("flashFrame() never throws and only flashes an unfocused window", async () => {
  await withChat(async (app, chat) => {
    await resetFlash(app);
    const focused = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFocused());
    await call(chat, (n) => n.flashFrame());
    if (focused) {
      await sleep(1_000);
      expect(await flashed(app)).not.toContain(true);
    } else {
      await expect.poll(async () => (await flashed(app)).at(-1)).toBe(true);
    }
    expect(await errors(app)).toEqual([]);

    // gaining focus stops the flashing
    await resetFlash(app);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].emit("focus");
    });
    await expect.poll(async () => (await flashed(app)).at(-1)).toBe(false);
  });
});

test("badge counts raise no error and show up where the platform reports them", async () => {
  await withChat(async (app, chat) => {
    await call(chat, (n) => n.setBadgeCount(3));
    if (process.platform === "darwin") {
      await expect.poll(() => app.evaluate(({ app: a }) => a.getBadgeCount())).toBe(3);
    } else if (process.platform === "win32") {
      // the overlay icon is shipped in the asar; fs is reached through
      // process.getBuiltinModule because `require` is not available here
      await expect
        .poll(() =>
          app.evaluate(({ app: a }) => {
            const get = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
            const fs = get?.("node:fs") as { existsSync(p: string): boolean } | undefined;
            return fs ? fs.existsSync(`${a.getAppPath()}/.vite/build/badges/3.ico`) : "no fs";
          }),
        )
        .not.toBe(false);
    }
    await call(chat, (n) => n.setBadgeCount(0));
    if (process.platform === "darwin") {
      await expect.poll(() => app.evaluate(({ app: a }) => a.getBadgeCount())).toBe(0);
    }
    await sleep(500);
    expect(await errors(app)).toEqual([]);
  });
});

test("native API surface", async () => {
  await withChat(async (_app, chat) => {
    const keys = await chat.evaluate(() => Object.keys((window as unknown as { native: object }).native));
    for (const key of [
      "flashFrame",
      "switchServer",
      "setBadgeCount",
      "onceScreenPicker",
      "screenPickerCallback",
      "versions",
    ]) {
      expect(keys).toContain(key);
    }
  });
});
