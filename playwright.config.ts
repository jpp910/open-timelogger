import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";
import { E2E_OUTBOX } from "./tests/e2e/constants";

const PORT = 3400;
const URL = `http://localhost:${PORT}`;
if (!process.env.TEST_DATABASE_URL?.includes("_test")) {
  throw new Error("The browser tests need TEST_DATABASE_URL (a database ending in _test).");
}

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: URL,
    locale: "pt-PT",
    timezoneId: "Europe/Lisbon",
    trace: "retain-on-failure",
    screenshot: process.env.TEST_REPORT_DIR ? "on" : "off",
  },
  projects: [
    {
      name: "computador",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    { name: "telemovel", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
  ],
  // The production build, on its own port, with the test database and its own emails.
  webServer: {
    command: `pnpm exec tsx --conditions=react-server tests/e2e/prepare-db.ts && pnpm build && pnpm start --port ${PORT}`,
    url: `${URL}/api/health`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      BETTER_AUTH_URL: URL,
      RESEND_API_KEY: "",
      EMAIL_OUTBOX_FILE: E2E_OUTBOX,
      PWNED_PASSWORDS_MODE: "simulated",
      DEMO_URL: "",
    },
  },
});
