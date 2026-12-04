/**
 * Visual regression baselines — full-page screenshots of every route,
 * in light and (for the home page) dark themes. First run creates the
 * baselines in tests/visual.spec.ts-snapshots/; later runs compare
 * against them and fail on unexpected visual change. Run with:
 *   npm run build && npm run visual
 * Update baselines deliberately after an intended redesign:
 *   npx playwright test --update-snapshots
 */
import { expect, test } from "@playwright/test";

const PAGES = ["/", "/tokens", "/components", "/themes", "/demo", "/analytics", "/marketplace", "/checkout", "/settings"] as const;

for (const path of PAGES) {
  test(`visual: ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveScreenshot(`${path.replaceAll("/", "_") || "home"}.png`, {
      fullPage: true,
      animations: "disabled",
    });
  });
}

test("visual: home in dark theme", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("ds-theme", "dark");
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveScreenshot("home-dark.png", {
    fullPage: true,
    animations: "disabled",
  });
});
