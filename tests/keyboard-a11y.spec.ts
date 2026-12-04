/**
 * Keyboard accessibility in a real browser — the Modal focus trap and
 * Tabs roving-tabindex behaviour, verified with real Tab/Shift+Tab/
 * arrow/Home/End key presses (jsdom cannot prove focus actually moves).
 * Run with: npm run build && npx playwright test tests/keyboard-a11y.spec.ts
 */
import { expect, test, type Page } from "@playwright/test";

/** Accessible name of the currently focused element. */
async function focusedName(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return "(none)";
    const labelled = (el as HTMLInputElement).labels?.[0]?.textContent?.trim();
    return (
      el.getAttribute("aria-label") ??
      labelled ??
      el.textContent?.trim() ??
      el.tagName.toLowerCase()
    );
  });
}

test("keyboard: Modal focus trap cycles, reverses, escapes, and returns focus", async ({
  page,
}) => {
  await page.goto("/accessibility");
  await page.waitForLoadState("networkidle");

  const trigger = page.getByTestId("trap-demo-open");
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Keyboard trap demo" });
  await expect(dialog).toBeVisible();

  // Focus moves into the dialog on open.
  expect(await focusedName(page)).toBe("Keyboard trap demo");

  // Tab cycles through the dialog's focusables in DOM order, then wraps.
  const tabStops: string[] = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Tab");
    tabStops.push(await focusedName(page));
  }
  expect(tabStops).toEqual([
    "Close dialog",
    "Your name",
    "Confirm",
    "Cancel",
    "Close dialog",
  ]);

  // Shift+Tab from the first stop wraps to the last.
  await page.keyboard.press("Shift+Tab");
  expect(await focusedName(page)).toBe("Cancel");

  // Escape closes and focus returns to the trigger.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.getAttribute("data-testid"))).toBe(
    "trap-demo-open",
  );
});

test("keyboard: Tabs arrow/Home/End navigation with roving tabindex", async ({ page }) => {
  await page.goto("/accessibility");
  await page.waitForLoadState("networkidle");

  const tabs = page.getByTestId("keyboard-tabs").getByRole("tab");
  await expect(tabs).toHaveCount(3);

  await tabs.nth(0).click();
  expect(await focusedName(page)).toBe("Tokens");
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("ArrowRight");
  expect(await focusedName(page)).toBe("Themes");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("ArrowRight");
  expect(await focusedName(page)).toBe("Components");

  // ArrowRight wraps from the last tab to the first.
  await page.keyboard.press("ArrowRight");
  expect(await focusedName(page)).toBe("Tokens");

  await page.keyboard.press("End");
  expect(await focusedName(page)).toBe("Components");

  await page.keyboard.press("Home");
  expect(await focusedName(page)).toBe("Tokens");

  await page.keyboard.press("ArrowLeft");
  expect(await focusedName(page)).toBe("Components");

  // Roving tabindex: only the selected tab is in the tab order.
  await expect(tabs.nth(0)).toHaveAttribute("tabindex", "-1");
  await expect(tabs.nth(1)).toHaveAttribute("tabindex", "-1");
  await expect(tabs.nth(2)).toHaveAttribute("tabindex", "0");
});
