import { test, expect } from "@playwright/test";

/**
 * Deploy smoke tests against the live site. Each covers a route family that
 * has broken a full deploy before (bad server-component data fetch, a
 * missing env var, a route that only 500s in production) — not business
 * logic, which the vitest suites already cover.
 */

test.describe("Fenrix Sports — read-only smoke", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await page.addInitScript(() => {
      localStorage.setItem("fenrix_intro_seen", "1");
      localStorage.setItem("fenrix_onboarding_done", "1");
    });
    await page.routeWebSocket(/.*/, () => {});
    await page.route("**/*", route => {
      const req = route.request();
      const url = new URL(req.url());
      const allowed = url.origin === new URL(baseURL!).origin
        || url.hostname.endsWith(".supabase.co");
      return allowed && ["GET", "HEAD", "OPTIONS"].includes(req.method()) ? route.continue() : route.abort();
    });
  });
  test("homepage loads with the site title and nav", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Fenrix/);
    await expect(page.getByRole("banner").getByRole("link", { name: "Fenrix home" })).toBeVisible();
  });

  test("header controls fit small phones and tablets", async ({ page }) => {
    await page.goto("/");
    const header = page.getByRole("banner");
    for (const width of [320, 360, 375, 390, 768, 820, 912]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      for (const name of [/Open global search/, /Notifications/, /Open menu/]) {
        await expect(header.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
      }
    }
  });

  test("/leagues renders at least one league card", async ({ page }) => {
    await page.goto("/leagues");
    await expect(page.getByRole("heading", { name: "Leagues" })).toBeVisible();
    // Team cards link out to /team/[slug] — one per enrolled team, grouped
    // under season cards. At least one must render for a live league site.
    const teamLinks = page.locator('a[href^="/team/"]');
    await expect(teamLinks.first()).toBeVisible();
    await expect(teamLinks).not.toHaveCount(0);
  });

  test("a finished football match page shows the final score", async ({ page }) => {
    await page.goto("/match/8d96289b-48b3-483f-87a3-b09648b4e882");
    await expect(page).toHaveTitle(/Mavericks FC 1\s*[-–]\s*2 Rangers City/i);
    const score = page.getByRole("group", { name: "Mavericks FC 1, Rangers City 2", exact: true });
    await expect(score).toBeVisible();
    await expect(score).toHaveText(/1\s*[-–]\s*2/);
  });

  test("/register shows the Coach/Athlete role selector", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("button", { name: "Coach" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Athlete" })).toBeVisible();
  });
});
