import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:3090",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/preview-for-tests.mjs",
    url: "http://127.0.0.1:3090",
    timeout: 45_000,
    reuseExistingServer: false,
  },
});
