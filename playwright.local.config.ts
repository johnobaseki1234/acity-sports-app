import { defineConfig, devices } from "@playwright/test";
import production from "./playwright.config";

// Run after npm run build. Only the app is local. Public data may be live.
const baseURL = "http://127.0.0.1:34752";
export default defineConfig({
  ...production,
  use: { ...production.use, baseURL },
  projects: [{ name: "local-chrome", use: { ...devices["Desktop Chrome"], channel: "chrome" } }],
  retries: 0,
  workers: 1,
  timeout: 60000,
  outputDir: ".next/cache/local-smoke",
  webServer: {
    command: "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 34752",
    url: baseURL + "/fenrix-logo.png",
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "ignore",
  },
});
