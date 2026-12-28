import { defineConfig, devices } from "@playwright/test";

// Each test installs and starts its own program (local/tests/program.ts): there is no shared one.
export default defineConfig({
  testDir: "./tests",
  outputDir: "../test-results/local",
  globalSetup: "./tests/build.ts",
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    locale: "pt-PT",
    timezoneId: "Europe/Lisbon",
    screenshot: process.env.TEST_REPORT_DIR ? "on" : "off",
  },
  projects: [{ name: "neste PC" }],
});
