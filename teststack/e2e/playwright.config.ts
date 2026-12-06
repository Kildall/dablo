import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "https://dablo-test.kildall.ar";
// Safety: this harness registers accounts and joins calls, so it must never
// be pointed at anything but the test stack.
if (new URL(baseURL).hostname !== "dablo-test.kildall.ar") {
  throw new Error(`E2E_BASE_URL must be on dablo-test.kildall.ar, got ${baseURL}`);
}

/**
 * Harness for the Pi test stack. Runs inside the `e2e` compose service
 * (mcr.microsoft.com/playwright, same version as @playwright/test), which sits
 * on the LAN at 10.0.10.93 and resolves the site to Caddy at 10.0.10.91.
 */
export default defineConfig({
  testDir: "./specs",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  // Two registrations plus two call joins on a Pi.
  timeout: 240_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    screenshot: "on",
    trace: "retain-on-failure",
    // The app's service worker would bypass page.route (used by lib/session.ts).
    serviceWorkers: "block",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          args: [
            "--use-fake-device-for-media-stream",
            "--use-fake-ui-for-media-stream",
            "--auto-select-desktop-capture-source=Entire screen",
          ],
        },
      },
    },
    {
      name: "firefox",
      use: {
        ...devices["Desktop Firefox"],
        launchOptions: {
          firefoxUserPrefs: {
            "media.navigator.streams.fake": true,
            "media.navigator.permission.disabled": true,
          },
        },
      },
    },
  ],
});
