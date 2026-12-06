import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { _electron as electron, type ElectronApplication, expect, type Locator, type Page } from "@playwright/test";

import type { Stub } from "./stub";

/** User-data dirs launchApp created (never the ones a caller passed in). */
const createdDirs = new Set<string>();
const dirOf = new WeakMap<ElectronApplication, string>();
/**
 * Apps closeApp or quitApp has ended. Playwright disposes an app's handle
 * once it has closed, and app.process() then throws, so ask isRunning.
 */
const ended = new WeakSet<ElectronApplication>();

/** Whether the app is still running (false once closeApp/quitApp ended it). */
export function isRunning(app: ElectronApplication): boolean {
  if (ended.has(app)) return false;
  try {
    const proc = app.process();
    return proc.exitCode === null && proc.signalCode === null;
  } catch {
    return false;
  }
}

function removeDir(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (err) {
    console.log(`could not remove ${dir}: ${(err as Error).message}`);
  }
  createdDirs.delete(dir);
}

// Whatever a test kept (keepUserData) goes when the worker exits; every app
// has exited by then because each test closes its apps in `finally`.
process.on("exit", () => {
  for (const dir of [...createdDirs]) removeDir(dir);
});

/**
 * Launch the packaged app (DESKTOP_APP) with a user-data dir of its own, so
 * the single-instance lock never collides between tests. Pass the returned
 * `userDataDir` back in to relaunch with the same data.
 */
export async function launchApp(
  opts: { userDataDir?: string; args?: string[] } = {},
): Promise<{ app: ElectronApplication; userDataDir: string }> {
  const executablePath = process.env.DESKTOP_APP;
  if (!executablePath) throw new Error("DESKTOP_APP must point at the packaged executable");
  let userDataDir = opts.userDataDir;
  if (!userDataDir) {
    userDataDir = mkdtempSync(join(tmpdir(), "dablo-e2e-"));
    createdDirs.add(userDataDir);
  }
  const extra = (process.env.DESKTOP_EXTRA_ARGS ?? "").split(/\s+/).filter(Boolean);
  const app = await electron.launch({
    executablePath,
    args: [`--user-data-dir=${userDataDir}`, ...extra, ...(opts.args ?? [])],
    timeout: 60_000,
  });
  dirOf.set(app, userDataDir);
  return { app, userDataDir };
}

/** The open window whose URL matches; polls app.windows() until timeoutMs. */
export async function windowAt(app: ElectronApplication, match: RegExp, timeoutMs = 30_000): Promise<Page> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    for (const page of app.windows()) {
      if (!page.isClosed() && match.test(page.url())) return page;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `no window matching ${match} after ${timeoutMs} ms; windows: ${JSON.stringify(app.windows().map((p) => p.url()))}`,
      );
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

function isContextLoss(err: unknown): boolean {
  return /context was destroyed|Cannot find context|navigat/i.test(String((err as Error)?.message ?? err));
}

/**
 * page.evaluate that survives a navigation or reload happening meanwhile:
 * retries while the error is a lost execution context, up to timeoutMs.
 */
export async function evalStable<R>(page: Page, fn: () => R | Promise<R>, timeoutMs = 15_000): Promise<R> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await page.evaluate(fn);
    } catch (err) {
      if (!isContextLoss(err) || Date.now() > deadline) throw err;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

/**
 * The app loads a chat URL and then reloads it once; evaluating in between
 * fails with "Execution context was destroyed". Returns once a script runs in
 * the reloaded document (its navigation type is "reload" and it has loaded);
 * throws after timeoutMs with what the page and the stub showed.
 */
export async function waitForReload(page: Page, stub?: Pick<Stub, "requests">, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last = "no answer";
  for (;;) {
    try {
      const state = await page.evaluate(() => ({
        type: (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type,
        ready: document.readyState,
      }));
      if (state.type === "reload" && state.ready === "complete") return;
      last = JSON.stringify(state);
    } catch (err) {
      if (!isContextLoss(err)) throw err;
      last = String((err as Error).message).split("\n")[0];
    }
    if (Date.now() > deadline) {
      throw new Error(
        `waitForReload: ${page.url()} did not reload within ${timeoutMs} ms (last: ${last}; stub saw ${JSON.stringify(stub?.requests ?? [])})`,
      );
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Replace shell.openExternal in the main process with a recorder at globalThis.__opened. */
export async function stubOpenExternal(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const g = globalThis as unknown as { __opened: string[] };
    g.__opened = [];
    (shell as { openExternal: unknown }).openExternal = async (url: string) => {
      g.__opened.push(url);
    };
  });
}

/** URLs recorded by stubOpenExternal. */
export async function openedExternal(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(() => (globalThis as unknown as { __opened?: string[] }).__opened ?? []);
}

/** Write every open window's DOM storage and cookies to disk now. */
export async function flushStorage(app: ElectronApplication): Promise<void> {
  await app.evaluate(async ({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      w.webContents.session.flushStorageData();
      await w.webContents.session.cookies.flushStore();
    }
  });
}

const timeout = (ms: number) => new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms));

function exitedPromise(app: ElectronApplication): Promise<void> {
  const proc = app.process();
  return new Promise<void>((resolve) => {
    if (proc.exitCode !== null || proc.signalCode !== null) resolve();
    else proc.once("exit", () => resolve());
  });
}

function afterExit(app: ElectronApplication, keepUserData: boolean): void {
  ended.add(app);
  const dir = dirOf.get(app);
  if (dir && !keepUserData && createdDirs.has(dir)) removeDir(dir);
}

/**
 * Hard exit, then (unless keepUserData) remove the app's user-data dir if
 * launchApp created it (in this launch or an earlier one with that dir).
 *
 * Limitation: this is not a real quit. Playwright's close() (app.quit) never
 * finished in CI, so the main process is ended with app.exit(0): before-quit,
 * will-quit and the windows' close handlers do NOT run, and state written
 * lazily (DOM storage) may not be on disk. Before relaunching with the same
 * user-data dir use quitApp (and flushStorage).
 *
 * To relaunch later with a user-data dir launchApp created, pass
 * `keepUserData: true` here (or to quitApp): otherwise the dir is removed.
 * An app that has already been closed or quit is left alone.
 *
 * Windows: the helper processes outlive a dead main process and keep the
 * worker from exiting, so the tree is killed while the main process is alive.
 */
export async function closeApp(app: ElectronApplication, opts: { keepUserData?: boolean } = {}): Promise<void> {
  if (!isRunning(app)) {
    afterExit(app, opts.keepUserData === true);
    return;
  }
  const proc = app.process();
  const pid = proc.pid;
  const exited = exitedPromise(app);
  const started = Date.now();
  let path: string;
  if (process.platform === "win32" && pid) {
    spawnSync("taskkill", ["/F", "/T", "/PID", String(pid)], { stdio: "ignore" });
    path = "taskkill /T";
  } else {
    app.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => {});
    path = "exit(0)";
  }
  if ((await Promise.race([exited, timeout(10_000)])) === "timeout") {
    app.close().catch(() => {});
    proc.kill("SIGKILL");
    await Promise.race([exited, timeout(10_000)]);
    path += " then SIGKILL";
  }
  console.log(`closeApp: ${path} after ${Date.now() - started} ms`);
  afterExit(app, opts.keepUserData === true);
}

/**
 * Real quit: app.quit() in the main process, so before-quit / will-quit and
 * the session teardown run as for a user. Falls back to closeApp's hard exit
 * after quitTimeoutMs. Logs and returns which path ran: "quit" when the app
 * exited by itself, "forced" after the fallback (or if it had already ended).
 */
export async function quitApp(
  app: ElectronApplication,
  opts: { keepUserData?: boolean; quitTimeoutMs?: number } = {},
): Promise<"quit" | "forced"> {
  if (!isRunning(app)) {
    afterExit(app, opts.keepUserData === true);
    return "forced";
  }
  const exited = exitedPromise(app);
  const started = Date.now();
  // what the app prints while quitting, shown if the quit stalls
  let output = "";
  const record = (chunk: Buffer | string) => {
    output = (output + chunk.toString()).slice(-2000);
  };
  const proc = app.process();
  proc.stdout?.on("data", record);
  proc.stderr?.on("data", record);
  // how far the quit got, shown if it stalls
  await app
    .evaluate(({ app: electronApp, BrowserWindow }) => {
      const g = globalThis as unknown as { __quitTrace: string[] };
      g.__quitTrace = [];
      const t0 = Date.now();
      const rec = (what: string) =>
        g.__quitTrace.push(`${Date.now() - t0}ms ${what} (windows ${BrowserWindow.getAllWindows().length})`);
      for (const ev of ["before-quit", "will-quit", "quit", "window-all-closed"] as const) {
        electronApp.on(ev as "quit", () => rec(ev));
      }
      for (const w of BrowserWindow.getAllWindows()) {
        w.on("close", () => rec(`close ${w.id}`));
        w.on("closed", () => rec(`closed ${w.id}`));
      }
    })
    .catch(() => {});
  app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => {});
  const result = await Promise.race([exited, timeout(opts.quitTimeoutMs ?? 10_000)]);
  proc.stdout?.off("data", record);
  proc.stderr?.off("data", record);
  if (result !== "timeout") {
    console.log(`quitApp: app.quit() exited after ${Date.now() - started} ms`);
    afterExit(app, opts.keepUserData === true);
    return "quit";
  }
  const trace = await Promise.race([
    app.evaluate(() => (globalThis as unknown as { __quitTrace?: string[] }).__quitTrace).catch(String),
    timeout(3_000),
  ]);
  console.log(
    `quitApp: app.quit() did not exit within ${Date.now() - started} ms; falling back to closeApp. Quit trace: ${JSON.stringify(trace)}. App output meanwhile: ${JSON.stringify(output)}`,
  );
  await closeApp(app, opts);
  return "forced";
}

/** The server selector window. */
export function selectorWindow(app: ElectronApplication): Promise<Page> {
  return windowAt(app, /selector\/index\.html/);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Ignore the error of an action whose page closed under it (a view switch). */
function closedIsFine(err: unknown): void {
  if (!/closed|destroyed|detached/i.test(String((err as Error)?.message ?? err))) throw err;
}

/** The selector card of the server at `url` (matched on its exact base URL). */
export function serverCard(sel: Page, url: string): Locator {
  const base = new URL(url).origin;
  return sel.locator(".server-card").filter({
    has: sel.locator(".card-url", { hasText: new RegExp(`^${escapeRe(base)}$`) }),
  });
}

/** Add a server on the selector page and wait for its card. */
export async function addServer(sel: Page, url: string): Promise<void> {
  await sel.fill("#server-url-input", url);
  await sel.click("#add-btn");
  await serverCard(sel, url).waitFor();
}

/**
 * Click the server's Connect button; returns the chat window once its
 * reload has finished (the selector window is destroyed meanwhile).
 */
export async function connect(app: ElectronApplication, sel: Page, stub: Stub): Promise<Page> {
  await serverCard(sel, stub.url).locator(".btn-connect").click({ noWaitAfter: true }).catch(closedIsFine);
  const chat = await windowAt(app, new RegExp("^" + escapeRe(stub.origin)));
  await waitForReload(chat, stub);
  return chat;
}

/** window.native.switchServer() on a chat page; returns the selector window. */
export async function switchServer(app: ElectronApplication, chat: Page): Promise<Page> {
  await chat
    .evaluate(() => (window as unknown as { native: { switchServer(): void } }).native.switchServer())
    .catch(closedIsFine);
  return selectorWindow(app);
}

/**
 * The picker needs two sources (one is shared without it), and xvfb without a
 * window manager lists only the screen. Patch desktopCapturer.getSources in the
 * main process (the handler looks it up at call time) so that a single real
 * source gets a renamed copy: same id, thumbnail and icon, so either pick
 * yields a working stream. Fails when the runner has no real source at all.
 * Returns the number of real sources.
 */
export async function ensureTwoSources(app: ElectronApplication): Promise<number> {
  const real = await app.evaluate(async ({ desktopCapturer }) => {
    type GetSources = typeof desktopCapturer.getSources;
    const realGet: GetSources = desktopCapturer.getSources.bind(desktopCapturer);
    const patched: GetSources = async (options) => {
      const sources = await realGet(options);
      if (sources.length !== 1) return sources;
      return [...sources, { ...sources[0], name: `${sources[0].name} (copy)` }];
    };
    try {
      desktopCapturer.getSources = patched;
    } catch {
      // a read-only property: try to redefine it below
    }
    if (desktopCapturer.getSources !== patched) {
      try {
        Object.defineProperty(desktopCapturer, "getSources", { value: patched, writable: true, configurable: true });
      } catch (err) {
        throw new Error(`could not patch desktopCapturer.getSources: ${String(err)}`);
      }
    }
    return (await realGet({ types: ["screen", "window"] })).length;
  });
  console.log(`real capture sources on this runner: ${real}`);
  const why = `no real capture source on this runner (count ${real}): the picker cannot be tested here`;
  expect(real, why).toBeGreaterThan(0);
  return real;
}
