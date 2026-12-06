import { type ElectronApplication, expect, type Page, test } from "@playwright/test";

import {
  addServer,
  closeApp,
  connect,
  flushStorage,
  isRunning,
  launchApp,
  quitApp,
  selectorWindow,
  serverCard,
  switchServer,
  windowAt,
} from "../lib/app";
import { type Stub, startStub } from "../lib/stub";

// The selector page and the chat page, as the renderer sees them.
type W = { serverSelector?: Record<string, unknown>; native?: Record<string, unknown> };

const windowCount = (app: ElectronApplication) => () => app.windows().filter((p) => !p.isClosed()).length;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const at = (stub: Stub) => new RegExp("^" + stub.origin.replace(/\./g, "\\."));

/** Runs a test body with stubs and apps that are always cleaned up. */
async function withStubs(n: number, body: (stubs: Stub[], apps: ElectronApplication[]) => Promise<void>) {
  const stubs: Stub[] = [];
  const apps: ElectronApplication[] = [];
  try {
    for (let i = 0; i < n; i++) stubs.push(await startStub());
    await body(stubs, apps);
  } finally {
    // closeApp leaves an app that has already quit alone
    for (const a of apps) await closeApp(a);
    for (const s of stubs) await s.close().catch(() => {});
  }
}

async function launch(apps: ElectronApplication[], userDataDir?: string, args?: string[]) {
  const launched = await launchApp({ userDataDir, args });
  apps.push(launched.app);
  return launched;
}

/** The text of every open window, joined (a view switch replaces the window). */
async function bodyTexts(app: ElectronApplication): Promise<string> {
  const texts = await Promise.all(
    app
      .windows()
      .filter((p) => !p.isClosed())
      .map((p) =>
        p
          .locator("body")
          .innerText({ timeout: 2000 })
          .catch(() => ""),
      ),
  );
  return texts.join("\n");
}

const getKey = (page: Page) =>
  page.evaluate(() => ({
    local: localStorage.getItem("k"),
    cookie: document.cookie.split("; ").includes("k=A"),
  }));

test("first launch shows the selector", async () => {
  await withStubs(0, async (_stubs, apps) => {
    const { app } = await launch(apps);
    const sel = await selectorWindow(app);
    expect(await sel.evaluate(() => typeof (window as unknown as W).serverSelector?.listServers)).toBe("function");
    expect(await sel.evaluate(() => (window as unknown as W).native === undefined)).toBe(true);
    await expect(sel.locator("#empty-state")).toBeVisible();
  });
});

test("add and connect", async () => {
  await withStubs(1, async ([stub], apps) => {
    const { app } = await launch(apps);
    const sel = await selectorWindow(app);
    await addServer(sel, stub.url);
    const chat = await connect(app, sel, stub);
    await expect.poll(windowCount(app)).toBe(1);
    await expect(chat).toHaveTitle(/stub chat/);
    expect(await chat.evaluate(() => typeof (window as unknown as W).native?.switchServer)).toBe("function");
    expect(await chat.evaluate(() => (window as unknown as W).serverSelector === undefined)).toBe(true);
    expect(stub.requests).toContain("GET /api/");
  });
});

test("bad addresses show an error and add nothing", async () => {
  await withStubs(2, async ([stub, closed], apps) => {
    const closedUrl = closed.url;
    await closed.close();
    const { app } = await launch(apps);
    const sel = await selectorWindow(app);
    const error = sel.locator("#add-error");

    await sel.fill("#server-url-input", "file:///etc/passwd");
    await sel.click("#add-btn");
    await expect(error).toContainText("Enter a web address");

    await sel.fill("#server-url-input", closedUrl);
    await sel.click("#add-btn");
    await expect(error).toContainText("Could not reach");

    await addServer(sel, stub.url);
    await sel.fill("#server-url-input", stub.url);
    await sel.click("#add-btn");
    await expect(error).toContainText("already in your list");
    await expect(sel.locator("#server-list .server-card")).toHaveCount(1);
  });
});

test("sessions are separate per server and survive a restart", async () => {
  test.setTimeout(150_000);
  await withStubs(2, async ([a, b], apps) => {
    const { app, userDataDir } = await launch(apps);
    let sel = await selectorWindow(app);
    await addServer(sel, a.url);
    let chat = await connect(app, sel, a);
    // a cookie ignores the port, so it shows the partitions apart even
    // though the two stubs share a host
    await chat.evaluate(() => {
      localStorage.setItem("k", "A");
      document.cookie = "k=A; max-age=3600; path=/";
    });

    sel = await switchServer(app, chat);
    await addServer(sel, b.url);
    chat = await connect(app, sel, b);
    expect(await getKey(chat)).toEqual({ local: null, cookie: false });

    sel = await switchServer(app, chat);
    chat = await connect(app, sel, a);
    expect(await getKey(chat)).toEqual({ local: "A", cookie: true });

    // Cookies are stored encrypted with the OS key (Keychain, DPAPI; Linux
    // falls back to a built-in key): is that key usable across a restart?
    const sealed = await app.evaluate(({ safeStorage }) =>
      safeStorage.isEncryptionAvailable() ? safeStorage.encryptString("probe").toString("base64") : null,
    );

    await flushStorage(app);
    // the user quits (tray Quit, Cmd+Q): the app must exit by itself
    expect(await quitApp(app, { keepUserData: true })).toBe("quit");

    const again = (await launch(apps, userDataDir)).app;
    sel = await selectorWindow(again);
    chat = await connect(again, sel, a);
    const cookies = await again.evaluate(async ({ BrowserWindow }) =>
      (await BrowserWindow.getAllWindows()[0].webContents.session.cookies.get({})).map((c) => `${c.name}@${c.domain}`),
    );
    const opened = await again.evaluate(({ safeStorage }, data) => {
      if (data === null) return "encryption unavailable in the first launch";
      try {
        return safeStorage.decryptString(Buffer.from(data, "base64"));
      } catch (err) {
        return `decrypt failed: ${String(err)}`;
      }
    }, sealed);
    console.log(`after the restart: cookies ${JSON.stringify(cookies)}, encrypted probe ${JSON.stringify(opened)}`);
    const restored = await getKey(chat);
    expect(restored.local).toBe("A");
    if (opened === "probe" || process.platform !== "darwin") {
      expect(restored.cookie).toBe(true);
    } else {
      // macOS has no fallback key: without the Keychain (Playwright starts the
      // app with --use-mock-keychain) the cookie does not come back; reported
      test.info().annotations.push({
        type: "not covered",
        description: `cookie persistence across a restart on macOS: the OS key is not usable under the e2e harness (${opened})`,
      });
      console.log(`NOT COVERED: cookie persistence across a restart (${opened})`);
    }
  });
});

test("double click on Connect opens one window", async () => {
  await withStubs(1, async ([stub], apps) => {
    const { app } = await launch(apps);
    const sel = await selectorWindow(app);
    await addServer(sel, stub.url);
    await serverCard(sel, stub.url)
      .locator(".btn-connect")
      .dblclick({ noWaitAfter: true })
      .catch(() => {});
    const chat = await windowAt(app, at(stub));
    await sleep(2000);
    expect(app.windows().length).toBe(1);

    // the main process ignores a second connect from the page as well
    const again = await switchServer(app, chat);
    const id = await serverCard(again, stub.url).getAttribute("data-id");
    await again
      .evaluate((serverId) => {
        const s = (window as any).serverSelector;
        s.connectToServer(serverId).catch(() => {});
        s.connectToServer(serverId).catch(() => {});
      }, id)
      .catch(() => {});
    await windowAt(app, at(stub));
    await sleep(2000);
    expect(app.windows().length).toBe(1);
    expect(isRunning(app)).toBe(true);
  });
});

test("switching keeps the app alive", async () => {
  test.setTimeout(120_000);
  await withStubs(1, async ([stub], apps) => {
    const { app } = await launch(apps);
    let sel = await selectorWindow(app);
    await addServer(sel, stub.url);
    for (let i = 0; i < 3; i++) {
      const chat = await connect(app, sel, stub);
      await expect.poll(windowCount(app)).toBe(1);
      sel = await switchServer(app, chat);
      await expect.poll(windowCount(app)).toBe(1);
      expect(isRunning(app)).toBe(true);
    }
  });
});

test("auto-connect", async () => {
  test.setTimeout(150_000);
  await withStubs(1, async ([stub], apps) => {
    const first = await launch(apps);
    const sel = await selectorWindow(first.app);
    await addServer(sel, stub.url);
    await serverCard(sel, stub.url).locator(".autoconnect-toggle").click();
    await expect(serverCard(sel, stub.url).locator(".autoconnect-checkbox")).toBeChecked();
    // stored in the main process before quitting
    await expect.poll(() => sel.evaluate(() => (window as any).serverSelector.getAutoConnectServerId())).not.toBeNull();
    expect(await quitApp(first.app, { keepUserData: true })).toBe("quit");

    // reachable: straight to the server, no selector
    const second = (await launch(apps, first.userDataDir)).app;
    await expect(await second.firstWindow()).toHaveURL(at(stub));
    await windowAt(second, at(stub));
    expect(second.windows().some((p) => /selector\/index\.html/.test(p.url()))).toBe(false);
    await expect.poll(windowCount(second)).toBe(1);
    expect(await quitApp(second, { keepUserData: true })).toBe("quit");

    // unreachable: the selector says it is connecting, retries for about
    // 30 s, then says it could not
    await stub.close();
    const third = (await launch(apps, first.userDataDir)).app;
    const waiting = await selectorWindow(third);
    await expect(waiting.locator("body")).toContainText("Connecting to 127.0.0.1");
    const started = Date.now();

    // a second launch during the wait brings that window forward
    const visible = () => third.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()));
    await third.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
    await expect.poll(visible).toEqual([false]);
    await third.evaluate(({ app }) => {
      app.emit("second-instance", {}, [], "");
    });
    await expect.poll(visible).toEqual([true]);
    expect(windowCount(third)()).toBe(1);

    await expect
      .poll(() => bodyTexts(third), { timeout: 60_000 })
      .toContain("Could not connect to 127.0.0.1");
    // not at the first failure
    expect(Date.now() - started).toBeGreaterThan(20_000);
    await expect.poll(windowCount(third)).toBe(1);
  });
});

test("auto-connect waits for a server that comes back", async () => {
  test.setTimeout(150_000);
  await withStubs(1, async ([stub], apps) => {
    const port = Number(new URL(stub.url).port);
    const first = await launch(apps);
    const sel = await selectorWindow(first.app);
    await addServer(sel, stub.url);
    await serverCard(sel, stub.url).locator(".autoconnect-toggle").click();
    await expect.poll(() => sel.evaluate(() => (window as any).serverSelector.getAutoConnectServerId())).not.toBeNull();
    expect(await quitApp(first.app, { keepUserData: true })).toBe("quit");

    await stub.close();
    const second = (await launch(apps, first.userDataDir)).app;
    const waiting = await selectorWindow(second);
    await expect(waiting.locator("body")).toContainText("Connecting to 127.0.0.1");

    // the server comes back on the same address during the wait
    const back = await startStub({ port });
    try {
      await windowAt(second, at(stub), 45_000);
      await expect.poll(windowCount(second)).toBe(1);
      expect(back.requests).toContain("GET /api/");
    } finally {
      await closeApp(second);
      await back.close().catch(() => {});
    }
  });
});

test("a server added by its API address auto-connects", async () => {
  test.setTimeout(150_000);
  await withStubs(1, async ([web], apps) => {
    // an API host: configuration at its root, naming the web app elsewhere
    const apiHost = await startStub({ apiRoot: true, app: web.url });
    try {
      const first = await launch(apps);
      const sel = await selectorWindow(first.app);
      await addServer(sel, apiHost.url);
      expect(apiHost.requests).toEqual(expect.arrayContaining(["GET /api/", "GET /"]));
      await serverCard(sel, apiHost.url).locator(".autoconnect-toggle").click();
      await expect.poll(() => sel.evaluate(() => (window as any).serverSelector.getAutoConnectServerId())).not.toBeNull();
      expect(await quitApp(first.app, { keepUserData: true })).toBe("quit");

      // probed where it validated: straight to its web app, no error
      const second = (await launch(apps, first.userDataDir)).app;
      await windowAt(second, at(web));
      expect(second.windows().some((p) => /selector\/index\.html/.test(p.url()))).toBe(false);
      await expect.poll(windowCount(second)).toBe(1);
    } finally {
      for (const a of apps) await closeApp(a);
      await apiHost.close().catch(() => {});
    }
  });
});

test("keyboard shortcut switches", async () => {
  await withStubs(1, async ([stub], apps) => {
    const { app } = await launch(apps);
    const sel = await selectorWindow(app);
    await addServer(sel, stub.url);
    await connect(app, sel, stub);
    // Keys injected in the browser process take the OS keys' path through
    // before-input-event. Playwright's keyboard (DevTools key events) never
    // reaches before-input-event: seen on all four CI targets.
    const modifier = process.platform === "darwin" ? "meta" : "control";
    await app.evaluate(({ BrowserWindow }, mod) => {
      const win = BrowserWindow.getAllWindows()[0];
      const contents = win.webContents;
      // a key press goes to the focused window
      win.focus();
      contents.focus();
      const modifiers: ("meta" | "control" | "shift")[] = [mod, "shift"];
      contents.sendInputEvent({ type: "keyDown", keyCode: "S", modifiers });
      // the window goes away on key down
      if (!contents.isDestroyed()) contents.sendInputEvent({ type: "keyUp", keyCode: "S", modifiers });
    }, modifier);
    await selectorWindow(app);
    await expect.poll(windowCount(app)).toBe(1);
  });
});

test("navigation is locked", async () => {
  await withStubs(1, async ([stub], apps) => {
    const { app } = await launch(apps);
    let sel = await selectorWindow(app);
    await addServer(sel, stub.url);
    const chat = await connect(app, sel, stub);
    await chat.evaluate(() => {
      location.href = "https://example.invalid/";
    });
    await sleep(1000);
    expect(chat.url().startsWith(stub.origin)).toBe(true);

    // nor by a redirect from the server's own origin
    await chat.evaluate(() => {
      location.href = "/go?to=" + encodeURIComponent("https://example.invalid/");
    });
    await expect.poll(() => stub.requests.some((r) => r.startsWith("GET /go?"))).toBe(true);
    await sleep(1000);
    expect(chat.url().startsWith(stub.origin)).toBe(true);
    expect(chat.url()).not.toContain("/go");
    // a redirect that stays on the origin is followed
    await chat.evaluate(() => {
      location.href = "/go?to=" + encodeURIComponent("/after");
    });
    await expect.poll(() => chat.url()).toContain("/after");

    sel = await switchServer(app, chat);
    await sel.evaluate(() => {
      location.href = "file:///";
    });
    await sleep(1000);
    expect(sel.url()).toMatch(/selector\/index\.html/);
  });
});

test("a stoat:// link is not carried over to another server", async () => {
  test.setTimeout(120_000);
  await withStubs(2, async ([a, b], apps) => {
    type Nav = { native: { onNavigate(cb: (path: string) => void): void }; __nav?: string[] };
    // the page says it is ready for links (once: the app then hands it every
    // link, and takes each one as followed); returns what it was told to open
    const listen = (page: Page) =>
      page.evaluate(() => {
        const w = window as unknown as Nav;
        w.__nav = [];
        w.native.onNavigate((path) => w.__nav?.push(path));
      });
    const followed = (page: Page) => page.evaluate(() => (window as unknown as Nav).__nav ?? []);
    // a second launch with a link, as Windows and Linux deliver it
    const sendLink = (app: ElectronApplication, link: string) =>
      app.evaluate(({ app: electronApp }, l) => {
        electronApp.emit("second-instance", {}, [l], "");
      }, link);

    const { app } = await launch(apps);
    let sel = await selectorWindow(app);
    await addServer(sel, a.url);
    let chat = await connect(app, sel, a);
    // arrives while server A is shown; its page has not asked for links yet
    await sendLink(app, "stoat://channel/for-a");

    sel = await switchServer(app, chat);
    await addServer(sel, b.url);
    chat = await connect(app, sel, b);
    await listen(chat);
    await sleep(1500);
    expect(await followed(chat)).toEqual([]);

    // a link that arrives for the server on screen is followed there
    await sendLink(app, "stoat://channel/for-b");
    await expect.poll(() => followed(chat)).toEqual(["/channel/for-b"]);
  });
});

test("the chat page cannot reach selector IPC", async () => {
  await withStubs(1, async ([stub], apps) => {
    const { app } = await launch(apps);
    const sel = await selectorWindow(app);
    // ipcMain.handle throws when the channel already has a handler
    const registered = await app.evaluate(({ ipcMain }) => {
      try {
        ipcMain.handle("server:list", () => null);
      } catch {
        return true;
      }
      ipcMain.removeHandler("server:list");
      return false;
    });
    expect(registered).toBe(true);
    await addServer(sel, stub.url);
    const chat = await connect(app, sel, stub);
    expect(await chat.evaluate(() => (window as unknown as W).serverSelector === undefined)).toBe(true);
  });
});

test("a hidden start does not hide the windows that follow", async () => {
  await withStubs(1, async ([stub], apps) => {
    const { app } = await launch(apps, undefined, ["--hidden"]);
    const sel = await selectorWindow(app);
    const visible = () =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()));
    expect(await visible()).toEqual([false]);

    // the user shows the window from the tray, then connects and switches
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());
    await expect.poll(visible).toEqual([true]);
    await addServer(sel, stub.url);
    const chat = await connect(app, sel, stub);
    await expect.poll(visible).toEqual([true]);
    await switchServer(app, chat);
    await expect.poll(visible).toEqual([true]);
  });
});
