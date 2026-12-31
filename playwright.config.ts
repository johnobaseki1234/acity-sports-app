import { defineConfig, devices } from "@playwright/test";

/**
 * Smoke tests only, run against the live deployment — no dev server to spin
 * up, no seed data to manage. These exist to catch a broken deploy (bad env
 * var, failed build, a route 500ing), not to cover business logic — that's
 * what the vitest integration/unit suites are for.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 1,
  reporter: "line",
  use: {
    baseURL: "https://fenrix-sports.vercel.app",
    trace: "off",
    serviceWorkers: "block",
    screenshot: "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
