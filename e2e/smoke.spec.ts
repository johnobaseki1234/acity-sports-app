import { test, expect } from "@playwright/test";

/**
 * Deploy smoke tests against the live site. Each covers a route family that
 * has broken a full deploy before (bad server-component data fetch, a
 * missing env var, a route that only 500s in production) — not business
 * logic, which the vitest suites already cover.
 */

test.describe("Fenrix Sports — live smoke", () => {
  test("homepage loads with the site title and nav", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Fenrix/);
    await expect(page.locator("header")).toBeVisible();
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
    // Mavericks FC 1-2 Rangers City — a known finished result in the seeded
    // ACFL data. The team names appear 2-3x on the page (hero, sr-only
    // heading, <title>), so scope to .first() rather than tripping
    // Playwright's strict-mode ambiguity check.
    await page.goto("/match/8d96289b-48b3-483f-87a3-b09648b4e882");
    await expect(page).toHaveTitle("Mavericks FC 1-2 Rangers City | Fenrix Sports");
    await expect(page.getByText("Mavericks FC").first()).toBeVisible();
    await expect(page.getByText("Rangers City").first()).toBeVisible();

    // The score itself: FootballMatchHero renders it as two ScoreDigit spans
    // either side of a dash — assert both digits are actually on screen, not
    // just present in the title.
    const scoreDigits = page.locator("span.text-6xl.font-black.leading-none.tabular-nums");
    await expect(scoreDigits).toHaveCount(2);
    await expect(scoreDigits.nth(0)).toHaveText("1");
    await expect(scoreDigits.nth(1)).toHaveText("2");
  });

  test("/register shows the Coach/Athlete role selector", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("button", { name: "Coach" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Athlete" })).toBeVisible();
  });
});
