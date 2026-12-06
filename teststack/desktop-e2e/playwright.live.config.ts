import { defineConfig } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "https://dablo-test.kildall.ar";
// Safety: these checks register accounts and join calls, so they must never
// be pointed at anything but the test stack.
if (new URL(baseURL).hostname !== "dablo-test.kildall.ar") {
  throw new Error(`E2E_BASE_URL must be on dablo-test.kildall.ar, got ${baseURL}`);
}

/**
 * Live checks of the packaged desktop app against the Pi test stack
 * (scripts/desktop/pi-e2e.sh). They run inside the test stack's `e2e` compose
 * service (LAN 10.0.10.93, resolves the site to Caddy at 10.0.10.91) with this
 * directory mounted at /dwork and teststack/e2e/lib synced to .e2e-lib/.
 *   DESKTOP_APP         path of the packaged executable (an e2e build)
 *   DESKTOP_EXTRA_ARGS  space-separated extra app args
 * The browser fixtures (the headless viewer of the screen share) use baseURL.
 */
export default defineConfig({
  testDir: "./live",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  // Registrations, a server and two call joins on a Pi.
  timeout: 240_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
    // The app's service worker would bypass page.route (used by .e2e-lib/session.ts).
    serviceWorkers: "block",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    launchOptions: {
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    },
  },
});
