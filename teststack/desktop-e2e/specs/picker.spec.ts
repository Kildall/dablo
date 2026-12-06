import { type ElectronApplication, expect, type Page, test } from "@playwright/test";

import { addServer, closeApp, connect, launchApp, selectorWindow } from "../lib/app";
import { type Stub, startStub } from "../lib/stub";

test.skip(process.platform === "darwin", "no screen-recording grant on CI; macOS 15 uses the system picker");

// The chat page as the stub and the preload shape it.
type Source = { idx: unknown; name: unknown; isFullScreen: unknown; image?: unknown; thumbnail?: unknown };
type W = {
  __share: string;
  __shares: string[];
  __sources: Source[] | null;
  native: {
    onceScreenPicker(cb: (sources: Source[]) => void): void;
    screenPickerCallback(idx: unknown, audio: unknown): void;
  };
};

/** Runs a body with a stub and an app connected to it, always cleaned up. */
async function withChat(body: (chat: Page, app: ElectronApplication) => Promise<void>) {
  let stub: Stub | undefined;
  let app: ElectronApplication | undefined;
  try {
    stub = await startStub();
    ({ app } = await launchApp());
    const sel = await selectorWindow(app);
    await addServer(sel, stub.url);
    const chat = await connect(app, sel, stub);
    await body(chat, app);
  } finally {
    if (app) await closeApp(app);
    if (stub) await stub.close().catch(() => {});
  }
}

/** How many sources the app's handler will see. */
function sourceCount(app: ElectronApplication): Promise<number> {
  return app.evaluate(
    async ({ desktopCapturer }) => (await desktopCapturer.getSources({ types: ["screen", "window"] })).length,
  );
}

/** With one source the app shares it without the picker, so the picker tests need two. */
async function needPicker(app: ElectronApplication): Promise<void> {
  const n = await sourceCount(app);
  console.log(`capture sources on this runner: ${n}`);
  test.skip(n < 2, `only ${n} capture source(s) on this runner: the app shares a single source without the picker`);
}

/** Register for the picker, click #share, return the sources the page got. */
async function requestPick(chat: Page): Promise<Source[]> {
  await chat.evaluate(() => {
    const w = window as unknown as W;
    w.__share = "";
    w.__sources = null;
    w.native.onceScreenPicker((s) => {
      w.__sources = s;
    });
  });
  await chat.click("#share");
  await chat.waitForFunction(() => (window as unknown as W).__sources !== null, undefined, { timeout: 20_000 });
  return chat.evaluate(() => (window as unknown as W).__sources as Source[]);
}

function answer(chat: Page, idx: unknown, audio: unknown): Promise<void> {
  return chat.evaluate(([i, a]) => (window as unknown as W).native.screenPickerCallback(i, a), [idx, audio] as const);
}

/** The result of the last share request, once it has settled. */
async function shareResult(chat: Page): Promise<string> {
  await chat.waitForFunction(() => (window as unknown as W).__share !== "", undefined, { timeout: 20_000 });
  return chat.evaluate(() => (window as unknown as W).__share);
}

test("sources carry thumbnails", async () => {
  await withChat(async (chat, app) => {
    await needPicker(app);
    const sources = await requestPick(chat);
    expect(sources.length).toBeGreaterThanOrEqual(1);
    for (const s of sources) {
      expect(Number.isInteger(s.idx)).toBe(true);
      expect(typeof s.name).toBe("string");
      expect(typeof s.isFullScreen).toBe("boolean");
    }
    const thumbs = sources
      .map((s) => s.thumbnail)
      .filter((t): t is string => typeof t === "string" && t.startsWith("data:image/png;base64,"));
    console.log(`thumbnail lengths: ${JSON.stringify(thumbs.map((t) => t.length))}`);
    expect(thumbs.some((t) => t.length > 1000)).toBe(true);
    await answer(chat, -1, false);
    expect(await shareResult(chat)).toMatch(/^err:/);
  });
});

test("picking a source starts the share", async () => {
  await withChat(async (chat, app) => {
    await needPicker(app);
    await requestPick(chat);
    await answer(chat, 0, false);
    expect(await shareResult(chat)).toBe("ok:1");
  });
});

test("cancel and bad answers reject", async () => {
  await withChat(async (chat, app) => {
    await needPicker(app);
    await requestPick(chat);
    await answer(chat, -1, false);
    expect(await shareResult(chat)).toMatch(/^err:/);

    await requestPick(chat);
    await answer(chat, 999, false);
    expect(await shareResult(chat)).toMatch(/^err:/);

    await requestPick(chat);
    await answer(chat, 0, false);
    expect(await shareResult(chat)).toBe("ok:1");
  });
});

test("a second request replaces the first", async () => {
  await withChat(async (chat, app) => {
    await needPicker(app);
    await app.evaluate(() => {
      const g = globalThis as unknown as { __mainErrors: string[] };
      g.__mainErrors = [];
      process.on("uncaughtException", (e) => g.__mainErrors.push(`uncaught: ${String(e)}`));
      process.on("unhandledRejection", (e) => g.__mainErrors.push(`unhandled: ${String(e)}`));
    });
    await requestPick(chat);
    await requestPick(chat);
    await answer(chat, 0, false);
    await chat.waitForFunction(() => (window as unknown as W).__shares.length >= 2, undefined, { timeout: 20_000 });
    // a stray late answer to the replaced request must not show up
    await new Promise((r) => setTimeout(r, 1_000));
    const shares = await chat.evaluate(() => (window as unknown as W).__shares);
    expect(shares.filter((s) => s === "ok:1")).toHaveLength(1);
    expect(shares).toHaveLength(2);
    expect(shares[0]).toMatch(/^err:/);
    expect(await app.evaluate(() => (globalThis as unknown as { __mainErrors: string[] }).__mainErrors)).toEqual([]);
  });
});

test("a single source is shared without the picker", async () => {
  await withChat(async (chat, app) => {
    const n = await sourceCount(app);
    test.skip(n !== 1, `${n} capture sources on this runner: the picker tests cover it`);
    await chat.evaluate(() => {
      const w = window as unknown as W;
      w.__sources = null;
      w.native.onceScreenPicker((s) => {
        w.__sources = s;
      });
    });
    await chat.click("#share");
    expect(await shareResult(chat)).toBe("ok:1");
    expect(await chat.evaluate(() => (window as unknown as W).__sources)).toBeNull();
  });
});
