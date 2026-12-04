/**
 * Shared axe helper for component tests. Runs axe-core against the
 * rendered container and asserts zero violations. axe in jsdom cannot
 * compute layout, so the colour-contrast rule reports "incomplete"
 * instead of a pass — contrast is covered separately by the token
 * contrast tests in docs/A11Y.md (computed from the real values).
 */
import axe from "axe-core";
import { expect } from "vitest";

export async function expectNoAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
  return results;
}
