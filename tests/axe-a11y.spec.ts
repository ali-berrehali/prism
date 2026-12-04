/**
 * Real-browser axe audit — runs axe-core in Chromium against the
 * served production build, with the colour-contrast rule enabled
 * (jsdom cannot check layout-dependent rules). Any violation fails
 * the spec, and CI runs this file, so a component cannot merge with
 * violations. Run with: npm run build && npx playwright test tests/axe-a11y.spec.ts
 */
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const AXE_SOURCE = readFileSync(
  join(process.cwd(), "node_modules", "axe-core", "axe.min.js"),
  "utf8",
);

type AxeViolation = {
  id: string;
  impact?: string;
  description: string;
  nodes: Array<{ html: string; target: string[] }>;
};

async function runAxe(page: Page) {
  await page.addScriptTag({ content: AXE_SOURCE });
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: typeof import("axe-core") }).axe;
    const results = await axe.run(document, {});
    return results.violations as unknown as AxeViolation[];
  });
}

const PAGES = ["/", "/tokens", "/components", "/themes", "/demo", "/accessibility", "/analytics", "/marketplace", "/checkout", "/settings"] as const;

for (const path of PAGES) {
  test(`axe: ${path} has 0 violations`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");

    if (path === "/accessibility") {
      // The page's own live axe report opens the Modal briefly while it
      // scans it, then closes it. Wait for the report to finish and for
      // the dialog to be gone, so the audit sees the page at rest.
      await expect(page.getByText(/across 10 components/)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 10_000 });
    }

    const violations = await runAxe(page);
    expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
  });
}
