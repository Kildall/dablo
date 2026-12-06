import { type APIRequestContext, type Browser, type ElectronApplication, expect, type Page, test } from "@playwright/test";

import {
  closeApp,
  ensureTwoSources,
  flushStorage,
  launchApp,
  quitApp,
  selectorWindow,
  serverCard,
  waitForReload,
  windowAt,
} from "../lib/app";
import { expectMediaFlowing, installRtcCapture, rtcSummary } from "../.e2e-lib/rtc";
import {
  accountEntry,
  type Credentials,
  joinServer,
  joinVoice,
  newClientPage,
  prepareContext,
  preparePage,
  registerUser,
  sessionToken,
  startScreenShare,
  uniqueSuffix,
  watchScreenShare,
} from "../.e2e-lib/session";
import { railTab, waitForSettingPersisted } from "../.e2e-lib/social";

/**
 * Live checks of the packaged desktop app against the Pi test stack
 * (playwright.live.config.ts, run by scripts/desktop/pi-e2e.sh). The helpers in
 * ../.e2e-lib are teststack/e2e/lib, synced there by the script. Every account
 * and server is created here with a unique name; nothing existing is touched.
 */

const ADDRESS = "dablo-test.kildall.ar";
const BASE = `https://${ADDRESS}`;
const AT_BASE = /^https:\/\/dablo-test\.kildall\.ar\//;
const LONG = 60_000;

/**
 * The shared helpers navigate with relative paths (page.goto("/login/create")),
 * which needs a baseURL; an Electron app's context has none. Resolve them
 * against the test stack on this page only.
 */
function anchorGoto(page: Page): void {
  const goto = page.goto.bind(page);
  page.goto = (url, options) => goto(new URL(url, BASE).href, options);
}

/** Electron context preparation as for a browser client (RTC probe, aborted CDN fetches). */
async function prepareApp(app: ElectronApplication): Promise<void> {
  try {
    await prepareContext(app.context());
  } catch (err) {
    // routing may be unavailable on an Electron context: keep the RTC probe
    console.log(`prepareContext on the app failed (${(err as Error).message}); installing the RTC probe only`);
    await installRtcCapture(app.context());
  }
}

/**
 * Click Connect on the test stack's card; returns its window once the app's
 * load-then-reload has finished, prepared for the shared helpers.
 */
async function connectLive(app: ElectronApplication, sel: Page): Promise<Page> {
  await serverCard(sel, BASE)
    .locator(".btn-connect")
    .click({ noWaitAfter: true })
    .catch((err: unknown) => {
      // the selector window may close under the click
      if (!/closed|destroyed|detached/i.test(String((err as Error)?.message ?? err))) throw err;
    });
  const chat = await windowAt(app, AT_BASE, LONG);
  await waitForReload(chat, undefined, LONG);
  anchorGoto(chat);
  await preparePage(chat);
  return chat;
}

/** Launch, add the test stack by bare address, check its card and connect. */
async function launchAndConnect(): Promise<{ app: ElectronApplication; userDataDir: string; chat: Page }> {
  const { app, userDataDir } = await launchApp();
  await prepareApp(app);
  const sel = await selectorWindow(app);
  await sel.fill("#server-url-input", ADDRESS);
  await sel.click("#add-btn");
  const card = serverCard(sel, BASE);
  await card.waitFor({ timeout: 30_000 });
  await expect(card.locator(".card-label")).toHaveText(ADDRESS);
  const chat = await connectLive(app, sel);
  return { app, userDataDir, chat };
}

/** Save a screenshot of `page` into the test output (best effort). */
async function shot(page: Page | undefined, name: string): Promise<void> {
  if (!page || page.isClosed()) return;
  const path = test.info().outputPath(`${name}.png`);
  if (await page.screenshot({ path }).then(() => true, () => false)) {
    await test.info().attach(name, { path, contentType: "image/png" });
  }
}

/**
 * A new server with a voice channel and an invite, owned by the user whose
 * session token is given; the same REST calls as teststack/e2e/lib/session.ts
 * createServerWithVoiceChannel, sent from the test runner (the Electron page
 * has no baseURL for page.request).
 */
async function createServer(
  request: APIRequestContext,
  token: string,
): Promise<{ serverId: string; voiceChannelId: string; inviteCode: string }> {
  const post = async <T>(path: string, data: unknown): Promise<T> => {
    const res = await request.post(`${BASE}/api${path}`, { headers: { "x-session-token": token }, data });
    if (!res.ok()) throw new Error(`POST /api${path} failed: ${res.status()} ${await res.text()}`);
    return (await res.json()) as T;
  };
  const server = await post<{ server: { _id: string } }>("/servers/create", { name: `desk-share-${uniqueSuffix()}` });
  const serverId = server.server._id;
  const channel = await post<{ _id: string }>(`/servers/${serverId}/channels`, {
    type: "Voice",
    name: `voice-${uniqueSuffix()}`,
  });
  const invite = await post<{ _id: string }>(`/channels/${channel._id}/invites`, {});
  return { serverId, voiceChannelId: channel._id, inviteCode: invite._id };
}

test("add the test stack by address and reach its login page", async () => {
  let app: ElectronApplication | undefined;
  let chat: Page | undefined;
  try {
    ({ app, chat } = await launchAndConnect());
    await expect(chat).toHaveURL(/^https:\/\/dablo-test\.kildall\.ar\/login/, { timeout: LONG });
    await expect(chat.locator('mdui-text-field[name="email"]').first()).toBeVisible({ timeout: LONG });
    await expect(chat.locator('mdui-text-field[name="password"]').first()).toBeVisible();
    console.log(`login page: ${chat.url()}`);
  } finally {
    await shot(chat, "login");
    if (app) await closeApp(app);
  }
});

test("register, restart, still logged in", async () => {
  let app: ElectronApplication | undefined;
  let chat: Page | undefined;
  let userDataDir = "";
  let creds: Credentials | undefined;
  try {
    ({ app, userDataDir, chat } = await launchAndConnect());
    creds = await registerUser(chat, "desk");
    console.log(`registered ${creds.username}`);
    const version = await chat.evaluate(
      () => (window as unknown as { native: { versions: { desktop(): string } } }).native.versions.desktop(),
    );
    console.log(`desktop version: ${version}`);
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(await chat.evaluate(() => Notification.permission)).toBe("granted");
    await shot(chat, "registered");

    await flushStorage(app);
    expect(await quitApp(app, { keepUserData: true })).toBe("quit");

    ({ app } = await launchApp({ userDataDir }));
    await prepareApp(app);
    const sel = await selectorWindow(app);
    await serverCard(sel, BASE).waitFor({ timeout: 30_000 });
    chat = await connectLive(app, sel);
    await expect(accountEntry(chat, creds.username)).toBeVisible({ timeout: LONG });
    expect(new URL(chat.url()).pathname.startsWith("/login")).toBe(false);
    console.log(`after the restart: ${chat.url()}, still logged in as ${creds.username}`);
  } finally {
    await shot(chat, "after-restart");
    if (app) await closeApp(app);
  }
});

/**
 * The desktop user creates a server with a voice channel, a headless browser
 * viewer joins it, both join the call; then the desktop user shares the screen
 * with `share` and the viewer must receive video.
 */
async function shareToViewer(
  browser: Browser,
  request: APIRequestContext,
  baseURL: string | undefined,
  share: (app: ElectronApplication, chat: Page) => Promise<void>,
): Promise<void> {
  let app: ElectronApplication | undefined;
  let chat: Page | undefined;
  let viewer: Page | undefined;
  try {
    ({ app, chat } = await launchAndConnect());
    await registerUser(chat, "desk-sharer");
    const server = await createServer(request, await sessionToken(chat));
    viewer = await newClientPage(browser, baseURL);
    await registerUser(viewer, "viewer");
    await joinServer(viewer, server.inviteCode);
    await joinVoice(chat, server.serverId, server.voiceChannelId);
    await joinVoice(viewer, server.serverId, server.voiceChannelId);
    await share(app, chat);
    await watchScreenShare(viewer);
    await expectMediaFlowing(viewer, "video");
    console.log(`viewer RTC: ${await rtcSummary(viewer)}`);
  } finally {
    await shot(chat, "desktop");
    await shot(viewer, "viewer");
    if (viewer) await viewer.context().close().catch(() => {});
    if (app) await closeApp(app);
  }
}

/** Names of the capture sources the app's picker handler will list (patched or not). */
function sourceNames(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(async ({ desktopCapturer }) =>
    (await desktopCapturer.getSources({ types: ["screen", "window"] })).map((s) => s.name),
  );
}

function pickerDialog(page: Page) {
  return page.locator("div.dialog").filter({ hasText: "Pick a Screen to Share" });
}

test("screen share through the desktop picker reaches a browser viewer", async ({ browser, request, baseURL }) => {
  await shareToViewer(browser, request, baseURL, async (app, chat) => {
    // xvfb without a window manager lists only the screen, which the app shares
    // without asking; a renamed copy makes the web client's dialog appear.
    const real = await ensureTwoSources(app);
    const names = await sourceNames(app);
    console.log(`real capture sources: ${real}; offered: ${JSON.stringify(names)}`);
    await chat.getByRole("button", { name: "Share screen" }).first().click();
    const picker = pickerDialog(chat);
    await expect(picker).toBeVisible({ timeout: 30_000 });
    await expect(picker.getByText(names[0], { exact: true }).first()).toBeVisible();
    let listed = 0;
    for (const name of names) {
      if (await picker.getByText(name, { exact: true }).first().isVisible()) listed += 1;
    }
    console.log(`picker dialog lists ${listed} of ${names.length} sources`);
    expect(listed).toBeGreaterThanOrEqual(1);
    // plan 5 Task 9: the thumbnails the app sends are drawn, and they decode
    const thumbs = picker.locator('img[src^="data:image/png"]');
    await expect(thumbs.first()).toBeVisible();
    const sizes = await thumbs.evaluateAll((imgs) =>
      imgs.map((img) => `${(img as HTMLImageElement).naturalWidth}x${(img as HTMLImageElement).naturalHeight}`),
    );
    console.log(`picker thumbnails: ${JSON.stringify(sizes)}`);
    expect(sizes.length).toBeGreaterThanOrEqual(1);
    for (const size of sizes) expect(size).not.toMatch(/^0x|x0$/);
    // and the frame rate of plan 3's quality tiers can be chosen here
    for (const rate of ["15 FPS", "30 FPS", "60 FPS"]) {
      await expect(picker.getByText(rate, { exact: true }).first()).toBeVisible();
    }
    await picker.getByText("15 FPS", { exact: true }).first().click();
    await expect(picker.getByText("720p 15FPS", { exact: true }).first()).toBeVisible();
    await shot(chat, "picker");
    await picker.getByRole("button", { name: "Go", exact: true }).click();
    await expect(picker).toHaveCount(0);
  });
});

test("with one capture source the screen is shared without the picker", async ({ browser, request, baseURL }) => {
  await shareToViewer(browser, request, baseURL, async (app, chat) => {
    const names = await sourceNames(app);
    console.log(`real capture sources: ${names.length} ${JSON.stringify(names)}`);
    test.skip(names.length !== 1, `${names.length} real capture sources: this variant needs exactly one`);
    // clicks Share screen and answers the web client's quality dialog if it asks
    await startScreenShare(chat);
    await expect(pickerDialog(chat)).toHaveCount(0);
  });
});

type NativeEvent = [string, unknown];

/**
 * Record, in the main process, what the page asks for over the badge and flash
 * channels and what the app then calls on Electron.
 */
async function recordBadgeAndFlash(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ app: electronApp, ipcMain, BrowserWindow }) => {
    const events: [string, unknown][] = [];
    (globalThis as unknown as { __e2eNative: [string, unknown][] }).__e2eNative = events;
    ipcMain.on("setBadgeCount", (_event, count) => events.push(["ipc:setBadgeCount", count]));
    ipcMain.on("flashFrame", (_event, flash) => events.push(["ipc:flashFrame", flash]));
    const setBadge = electronApp.setBadgeCount.bind(electronApp);
    electronApp.setBadgeCount = (count?: number) => {
      events.push(["app.setBadgeCount", count]);
      return setBadge(count);
    };
    const flash = BrowserWindow.prototype.flashFrame;
    BrowserWindow.prototype.flashFrame = function (flag: boolean) {
      events.push(["win.flashFrame", flag]);
      return flash.call(this, flag);
    };
  });
}

function nativeEvents(app: ElectronApplication): Promise<NativeEvent[]> {
  return app.evaluate(() => (globalThis as unknown as { __e2eNative: [string, unknown][] }).__e2eNative);
}

test("an incoming friend request sets the badge and flashes the frame", async ({ browser, request, baseURL }) => {
  let app: ElectronApplication | undefined;
  let chat: Page | undefined;
  let sender: Page | undefined;
  try {
    ({ app, chat } = await launchAndConnect());
    const desk = await registerUser(chat, "desk-badge");
    const me = await request.get(`${BASE}/api/users/@me`, { headers: { "x-session-token": await sessionToken(chat) } });
    expect(me.ok()).toBe(true);
    const { _id: id, discriminator } = (await me.json()) as { _id: string; discriminator: string };

    sender = await newClientPage(browser, baseURL);
    const from = await registerUser(sender, "badge-sender");

    await recordBadgeAndFlash(app);
    // The web client alerts outside the app only with desktop notifications
    // "allowed" (shouldAlertDesktop). It turns the setting on at the first click
    // after load; the desktop app has already granted the permission.
    await expect(async () => {
      await railTab(chat!, "online").click();
      await waitForSettingPersisted(chat!, id, "notifications:desktop", "allowed");
    }).toPass({ timeout: 45_000 });
    // a window in the background: the client only alerts, and the app only
    // flashes, when the window is not focused
    const focused = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
      win?.blur();
      return win?.isFocused() ?? false;
    });
    // Playwright makes every page it drives report focus; turn that off so
    // the page sees the window's real state
    const cdp = await chat.context().newCDPSession(chat);
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
    const hasFocus = () => chat!.evaluate(() => document.hasFocus());
    await expect.poll(hasFocus, { timeout: 5_000 }).toBe(false);
    console.log(`desktop window focused after blur: ${focused}; document.hasFocus(): false`);

    const sent = await request.post(`${BASE}/api/users/friend`, {
      headers: { "x-session-token": await sessionToken(sender) },
      data: { username: `${desk.username}#${discriminator}` },
    });
    expect(sent.ok(), `POST /users/friend: ${sent.status()}`).toBe(true);

    const has = (events: NativeEvent[], name: string, ok: (value: unknown) => boolean) =>
      events.some(([n, v]) => n === name && ok(v));
    const positive = (v: unknown) => typeof v === "number" && v >= 1;
    await expect
      .poll(async () => has(await nativeEvents(app!), "ipc:setBadgeCount", positive), { timeout: 30_000 })
      .toBe(true);
    await expect
      .poll(async () => has(await nativeEvents(app!), "ipc:flashFrame", (v) => v === true), { timeout: 30_000 })
      .toBe(true);
    await expect
      .poll(async () => has(await nativeEvents(app!), "app.setBadgeCount", positive), { timeout: 15_000 })
      .toBe(true);
    const events = await nativeEvents(app);
    console.log(`badge and flash events: ${JSON.stringify(events)}`);
    if (!focused) expect(has(events, "win.flashFrame", (v) => v === true)).toBe(true);
    await expect(chat.getByText(`${from.username} sent you a friend request`).first()).toBeVisible({ timeout: 30_000 });
  } finally {
    await shot(chat, "badge");
    if (sender) await sender.context().close().catch(() => {});
    if (app) await closeApp(app);
  }
});
