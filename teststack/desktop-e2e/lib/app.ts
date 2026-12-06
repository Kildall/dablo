import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { _electron as electron, type ElectronApplication, type Page } from "@playwright/test";

/**
 * Launch the packaged app (DESKTOP_APP) with a user-data dir of its own, so
 * the single-instance lock never collides between tests.
 */
export async function launchApp(
  opts: { userDataDir?: string; args?: string[] } = {},
): Promise<{ app: ElectronApplication; userDataDir: string }> {
  const executablePath = process.env.DESKTOP_APP;
  if (!executablePath) throw new Error("DESKTOP_APP must point at the packaged executable");
  const userDataDir = opts.userDataDir ?? mkdtempSync(join(tmpdir(), "dablo-e2e-"));
  const extra = (process.env.DESKTOP_EXTRA_ARGS ?? "").split(/\s+/).filter(Boolean);
  const app = await electron.launch({
    executablePath,
    args: [`--user-data-dir=${userDataDir}`, ...extra, ...(opts.args ?? [])],
    timeout: 60_000,
  });
  return { app, userDataDir };
}

/** The open window whose URL matches; polls app.windows() until timeoutMs. */
export async function windowAt(app: ElectronApplication, match: RegExp, timeoutMs = 30_000): Promise<Page> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    for (const page of app.windows()) {
      if (match.test(page.url())) return page;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `no window matching ${match} after ${timeoutMs} ms; windows: ${JSON.stringify(app.windows().map((p) => p.url()))}`,
      );
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

/**
 * The app loads its URL and then reloads once; evaluating in between fails
 * with "Execution context was destroyed". Wait until the stub has served the
 * page twice (load + reload) and the page has loaded again.
 */
export async function waitForReload(
  page: Page,
  stub: { requests: string[] },
  path = "/",
  timeoutMs = 30_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (stub.requests.filter((r) => r === `GET ${path}`).length < 2) {
    if (Date.now() > deadline) throw new Error(`stub never saw a second GET ${path}: ${JSON.stringify(stub.requests)}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.waitForLoadState("load");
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

/**
 * Terminate the app. Playwright's close() asks it to quit, but in CI that path
 * never finished (the app's deferred will-quit / tray handling), so exit the
 * main process directly, and kill the process tree if even that hangs.
 */
export async function closeApp(app: ElectronApplication): Promise<void> {
  const proc = app.process();
  const pid = proc.pid;
  const exited = new Promise<void>((resolve) => {
    if (proc.exitCode !== null || proc.signalCode !== null) resolve();
    else proc.once("exit", () => resolve());
  });
  const timeout = (ms: number) => new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms));
  const treeKill = () => {
    // Windows: helper processes outlive a killed main process and keep the
    // test worker from exiting, so kill the tree while the main one is alive.
    if (process.platform === "win32" && pid) {
      spawnSync("taskkill", ["/F", "/T", "/PID", String(pid)], { stdio: "ignore" });
    } else {
      proc.kill("SIGKILL");
    }
  };
  const started = Date.now();
  app.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => {});
  const graceful = (await Promise.race([exited, timeout(10_000)])) !== "timeout";
  if (!graceful) {
    app.close().catch(() => {});
    treeKill();
    await Promise.race([exited, timeout(10_000)]);
  } else if (process.platform === "win32") {
    treeKill();
  }
  console.log(`closeApp: ${graceful ? "exit(0)" : "killed"} after ${Date.now() - started} ms`);
}
