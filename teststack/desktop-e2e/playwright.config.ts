import { defineConfig } from "@playwright/test";

/**
 * Drives the packaged desktop app (an e2e build with the inspector fuse on)
 * against a local stub server. Environment contract:
 *   DESKTOP_APP             path of the packaged executable (required)
 *   DESKTOP_EXTRA_ARGS      space-separated extra app args (e.g. --no-sandbox)
 *   DESKTOP_EXPECT_VERSION  version the build must report
 */
export default defineConfig({
  testDir: "./specs",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: { trace: "retain-on-failure" },
});
