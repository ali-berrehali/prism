/**
 * End-to-end flows — the main user journeys across the real pages,
 * run against the production build. Selectors use roles and visible
 * text, never brittle CSS; Playwright auto-waiting replaces sleeps.
 * Run with: npm run build && npx playwright test tests/e2e.spec.ts
 */
import { expect, test, type Page } from "@playwright/test";

/** Current theme from the <html> attribute (the source of truth). */
async function currentTheme(page: Page): Promise<string | null> {
  return page.evaluate(() =>
    document.documentElement.getAttribute("data-theme"),
  );
}

/** Stored built-in theme id, or null when nothing is saved. */
async function storedTheme(page: Page): Promise<string | null> {
  return page.evaluate(() => localStorage.getItem("ds-theme"));
}

/** Stored marketplace theme id, or null when none is applied. */
async function storedMarketplaceTheme(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem("ds-marketplace-theme");
    if (!raw) return null;
    try {
      return (JSON.parse(raw) as { id?: unknown }).id as string;
    } catch {
      return null;
    }
  });
}

function themeToggle(page: Page) {
  return page.getByRole("group", { name: "Colour theme" });
}

test.describe("Token Studio", () => {
  test("home shows the token counts: 109 tokens, 5 themes", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("109", { exact: true })).toBeVisible();
    await expect(page.getByText("design tokens in source")).toBeVisible();
    await expect(
      page.getByText("Prism 0.3.0 — 10 components, 109 tokens, 5 themes."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "PRISM — Design System home" }),
    ).toBeVisible();
  });

  test("token studio renders every group with counts", async ({ page }) => {
    await page.goto("/tokens");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Token Studio" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Primitive colours \(\d+\)/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Semantic colours (27)" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Spacing \(\d+\)/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Type scale \(\d+\)/ }),
    ).toBeVisible();
    // A known semantic token row is present with its value.
    await expect(page.getByText("color.surface.default")).toBeVisible();
    await expect(page.getByText("color.interactive.default")).toBeVisible();
  });

  test("copy a token value to the clipboard", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tokens");
    await page.waitForLoadState("networkidle");

    const semanticSection = page.locator("section", {
      has: page.getByRole("heading", { name: "Semantic colours (27)" }),
    });
    const copyButton = semanticSection
      .getByRole("button", { name: /^Copy value / })
      .first();
    const expected = (await copyButton.getAttribute("aria-label"))?.replace(
      "Copy value ",
      "",
    );
    expect(expected, "copy button carries the token value").toBeTruthy();

    await copyButton.click();
    await expect(copyButton).toHaveText("Copied");
    const clipboard = await page.evaluate(() =>
      navigator.clipboard.readText(),
    );
    expect(clipboard).toBe(expected);
  });

  // Token Studio search shipped 4 Dec 2026 — the control narrows all
  // four tables client-side, matching token path and value.
  test("search/filter narrows the token tables", async ({ page }) => {
    await page.goto("/tokens");
    await page.waitForLoadState("networkidle");
    const search = page.getByRole("searchbox", { name: /search tokens/i });
    await expect(search).toBeVisible();
    await search.fill("surface");
    await expect(page.getByText("color.surface.default")).toBeVisible();
    await expect(page.getByText("color.interactive.default")).toHaveCount(0);
  });
});

test.describe("Component Explorer", () => {
  test("button playground: variant and size update the live button and snippet", async ({
    page,
  }) => {
    await page.goto("/components");
    await page.waitForLoadState("networkidle");

    const playground = page.locator("section", {
      has: page.getByRole("heading", { name: "Button" }),
    });
    const snippet = playground.locator("pre").first();
    await expect(snippet).toContainText('variant="primary"');
    await expect(snippet).toContainText('size="md"');

    await page
      .getByRole("group", { name: "Button variant" })
      .getByRole("button", { name: "danger", exact: true })
      .click();
    await expect(snippet).toContainText('variant="danger"');
    await expect(
      page
        .getByRole("group", { name: "Button variant" })
        .getByRole("button", { name: "danger", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");

    await page
      .getByRole("group", { name: "Button size" })
      .getByRole("button", { name: "lg", exact: true })
      .click();
    await expect(snippet).toContainText('size="lg"');

    // The live button still renders with the chosen props.
    await expect(
      page.getByRole("button", { name: "Live button" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Live button" }),
    ).toBeEnabled();
  });

  test("button playground: disabled toggle disables the live button and snippet", async ({
    page,
  }) => {
    await page.goto("/components");
    await page.waitForLoadState("networkidle");

    const snippet = page
      .locator("section", {
        has: page.getByRole("heading", { name: "Button" }),
      })
      .locator("pre")
      .first();
    const liveButton = page.getByRole("button", { name: "Live button" });
    const disabledToggle = page.getByLabel("Disabled");

    await disabledToggle.check();
    await expect(liveButton).toBeDisabled();
    await expect(snippet).toContainText("disabled");

    await disabledToggle.uncheck();
    await expect(liveButton).toBeEnabled();
    await expect(snippet).not.toContainText("disabled");
  });

  test("component explorer lists all 10 components with docs", async ({
    page,
  }) => {
    await page.goto("/components");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByText("10 components, live, with props and accessibility rules."),
    ).toBeVisible();
    for (const name of [
      "Button",
      "Badge",
      "Card",
      "Input",
      "Select",
      "Table",
      "Modal",
      "Toast",
      "Tabs",
      "Progress",
    ]) {
      // Headings carry a category badge too ("Button Actions"), so
      // match by substring, not by exact accessible name.
      await expect(
        page.getByRole("heading", { name }),
      ).toBeVisible();
    }
    // Badge showcase renders every tone.
    for (const tone of ["Neutral", "Brand", "Success", "Warning", "Danger", "Info"]) {
      await expect(page.getByText(tone, { exact: true }).first()).toBeVisible();
    }
  });
});

test.describe("Themes", () => {
  test("theme toggle switches dark and persists after reload", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await themeToggle(page)
      .getByRole("button", { name: "Dark", exact: true })
      .click();
    await expect.poll(() => currentTheme(page)).toBe("dark");
    await expect(await storedTheme(page)).toBe("dark");
    await expect(
      themeToggle(page).getByRole("button", { name: "Dark", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");

    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect.poll(() => currentTheme(page)).toBe("dark");
    await expect(await storedTheme(page)).toBe("dark");
  });

  test("theme toggle switches sunset and persists after reload", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await themeToggle(page)
      .getByRole("button", { name: "Sunset", exact: true })
      .click();
    await expect.poll(() => currentTheme(page)).toBe("sunset");
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect.poll(() => currentTheme(page)).toBe("sunset");
    await expect(await storedTheme(page)).toBe("sunset");

    // Back to light, so later tests start clean (fresh contexts
    // already isolate storage, this is belt and braces).
    await themeToggle(page)
      .getByRole("button", { name: "Light", exact: true })
      .click();
    await expect.poll(() => currentTheme(page)).toBe("light");
  });

  test("themes page applies dark and sunset, and the switch re-skins the app", async ({
    page,
  }) => {
    await page.goto("/themes");
    await page.waitForLoadState("networkidle");

    const surfaceBefore = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue(
        "--color-surface-default",
      ),
    );
    await page
      .getByRole("button", { name: "Apply Dark", exact: true })
      .click();
    await expect.poll(() => currentTheme(page)).toBe("dark");
    await expect(await storedTheme(page)).toBe("dark");
    const surfaceDark = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue(
        "--color-surface-default",
      ),
    );
    expect(surfaceDark.trim()).not.toBe(surfaceBefore.trim());

    await page
      .getByRole("button", { name: "Apply Sunset", exact: true })
      .click();
    await expect.poll(() => currentTheme(page)).toBe("sunset");
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect.poll(() => currentTheme(page)).toBe("sunset");
  });
});

test.describe("Marketplace", () => {
  test("preview Ocean without persisting: no storage write, gone after reload", async ({
    page,
  }) => {
    await page.goto("/marketplace");
    await page.waitForLoadState("networkidle");

    await page
      .getByRole("button", { name: "Preview", exact: true })
      .first()
      .click();
    await expect(
      page.getByText("Previewing Ocean. Preview is not saved — Apply to keep it."),
    ).toBeVisible();
    await expect(page.getByText("Previewing", { exact: true })).toBeVisible();
    expect(await storedMarketplaceTheme(page)).toBeNull();
    // The preview layer is installed for this session only.
    await expect(
      page.evaluate(() => document.getElementById("marketplace-theme")),
    ).not.toBeNull();

    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(await storedMarketplaceTheme(page)).toBeNull();
    await expect(page.getByText("Applied", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Previewing", { exact: true })).toHaveCount(0);
  });

  test("apply Ocean persists after reload", async ({ page }) => {
    await page.goto("/marketplace");
    await page.waitForLoadState("networkidle");

    await page
      .getByRole("button", { name: "Apply", exact: true })
      .first()
      .click();
    await expect(
      page.getByText("Ocean applied. It will survive reload."),
    ).toBeVisible();
    await expect(page.getByText("Applied", { exact: true })).toBeVisible();
    expect(await storedMarketplaceTheme(page)).toBe("ocean");

    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(await storedMarketplaceTheme(page)).toBe("ocean");
    await expect(page.getByText("Applied", { exact: true })).toBeVisible();
    await expect.poll(() => currentTheme(page)).toBe("light");
  });

  test("apply Forest persists after reload", async ({ page }) => {
    await page.goto("/marketplace");
    await page.waitForLoadState("networkidle");

    await page
      .getByRole("button", { name: "Apply", exact: true })
      .nth(1)
      .click();
    await expect(
      page.getByText("Forest applied. It will survive reload."),
    ).toBeVisible();
    expect(await storedMarketplaceTheme(page)).toBe("forest");

    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(await storedMarketplaceTheme(page)).toBe("forest");
    await expect(page.getByText("Applied", { exact: true })).toBeVisible();
  });

  test("upload a valid pasted theme JSON and apply it", async ({ page }) => {
    await page.goto("/marketplace");
    await page.waitForLoadState("networkidle");

    await page.getByLabel("Theme name (optional)").fill("Test theme");
    await page
      .getByLabel("Theme JSON")
      .fill(
        `{"color": {"surface": {"default": {"$type": "color", "$value": "#0b3d5c"}}}}`,
      );
    await page
      .getByRole("button", { name: "Validate theme", exact: true })
      .click();
    await expect(
      page.getByText("Theme is valid. Preview it, then Apply to keep it."),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Uploaded theme: Test theme" }),
    ).toBeVisible();
    await expect(
      page.getByText("Valid theme with 1 token overrides."),
    ).toBeVisible();

    // Apply the uploaded theme and confirm it persists.
    const uploadedSection = page.locator("section", {
      has: page.getByRole("heading", { name: "Uploaded theme: Test theme" }),
    });
    await uploadedSection
      .getByRole("button", { name: "Apply", exact: true })
      .click();
    await expect(
      page.getByText("Test theme applied. It will survive reload."),
    ).toBeVisible();
    expect(await storedMarketplaceTheme(page)).toBe("custom");

    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(await storedMarketplaceTheme(page)).toBe("custom");
  });

  test("upload an invalid theme JSON: the error names the bad key", async ({
    page,
  }) => {
    await page.goto("/marketplace");
    await page.waitForLoadState("networkidle");

    await page
      .getByLabel("Theme JSON")
      .fill(
        `{"color": {"surface": {"bogus-token": {"$type": "color", "$value": "#123456"}}}}`,
      );
    await page
      .getByRole("button", { name: "Validate theme", exact: true })
      .click();
    const alert = page
      .locator("[role='alert']")
      .filter({ hasText: "This theme is not valid" });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(
      'Unknown token "color.surface.bogus-token"',
    );
    await expect(page.getByText("Uploaded theme:")).toHaveCount(0);
  });

  test("upload a theme with a bad colour: the error names the bad key", async ({
    page,
  }) => {
    await page.goto("/marketplace");
    await page.waitForLoadState("networkidle");

    await page
      .getByLabel("Theme JSON")
      .fill(
        `{"color": {"surface": {"default": {"$type": "color", "$value": "not-a-colour"}}}}`,
      );
    await page
      .getByRole("button", { name: "Validate theme", exact: true })
      .click();
    const alert = page
      .locator("[role='alert']")
      .filter({ hasText: "This theme is not valid" });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(
      'Bad colour at "color.surface.default"',
    );
  });
});

test.describe("Checkout", () => {
  test("cart renders with computed totals", async ({ page }) => {
    await page.goto("/checkout");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Prism Shop — checkout" }),
    ).toBeVisible();
    await expect(page.getByText("Prism Pro licence (1 year)")).toBeVisible();
    await expect(page.getByText("Token wall poster")).toBeVisible();
    await expect(page.getByText("Accessibility audit (one page)")).toBeVisible();
    await expect(page.getByText("Step 1 of 3: Cart")).toBeVisible();
    // 49 + 2 x 24 + 99 = 196; free shipping over $100.
    await expect(page.getByText("$196.00").first()).toBeVisible();
    await expect(page.getByText("Free", { exact: true }).first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue to shipping" }),
    ).toBeVisible();
  });

  test("shipping form blocks an empty submit with field errors", async ({
    page,
  }) => {
    await page.goto("/checkout");
    await page.waitForLoadState("networkidle");
    await page
      .getByRole("button", { name: "Continue to shipping" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Shipping details" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Continue to review" })
      .click();
    await expect(page.getByText("Full name is required.")).toBeVisible();
    await expect(page.getByText("Email is required.")).toBeVisible();
    await expect(page.getByText("Street address is required.")).toBeVisible();
    await expect(page.getByText("Choose a country.")).toBeVisible();
    await expect(page.getByText("Choose a shipping method.")).toBeVisible();
    // Still on the shipping step.
    await expect(
      page.getByRole("heading", { name: "Shipping details" }),
    ).toBeVisible();
  });

  test("full order flow: fill shipping, review, confirm, toast and confirmation", async ({
    page,
  }) => {
    await page.goto("/checkout");
    await page.waitForLoadState("networkidle");
    await page
      .getByRole("button", { name: "Continue to shipping" })
      .click();

    await page.getByLabel("Full name").fill("Ali Berrehail");
    await page.getByLabel("Email").fill("ali@example.com");
    await page.getByLabel("Street address").fill("12 Market Street");
    await page.getByLabel("Country").selectOption("algeria");
    await page.getByLabel("Shipping method").selectOption("standard");
    await page
      .getByRole("button", { name: "Continue to review" })
      .click();

    await expect(
      page.getByRole("heading", { name: "Review and pay" }),
    ).toBeVisible();
    await expect(page.getByText(/Ali Berrehail — 12 Market Street/)).toBeVisible();
    // Payment tabs are system components: card tab is the default.
    await expect(
      page.getByRole("tab", { name: "Pay by card" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Card number")).toBeVisible();

    await page
      .getByRole("button", { name: "Place order — $196.00" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Confirm your order?" });
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole("button", { name: "Confirm order", exact: true })
      .click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/Order PR-\d+ placed\./)).toBeVisible();
    await expect(page.getByText("Order confirmed", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Thank you, Ali Berrehail!" }),
    ).toBeVisible();
    await expect(page.getByText(/Total charged: \$196\.00/)).toBeVisible();
  });
});

test.describe("Analytics", () => {
  test("dashboard shows the real figures: 85% adoption, 184 uses", async ({
    page,
  }) => {
    await page.goto("/analytics");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Adoption analytics" }),
    ).toBeVisible();
    await expect(page.getByText("85%", { exact: true }).first()).toBeVisible();
    await expect(
      page.getByText("23 of 27 semantic tokens used"),
    ).toBeVisible();

    // Component usage table: the per-component counts sum to 184.
    // (182 before the Token Studio search shipped 4 Dec 2026, which
    // added one <Input> and one <Badge> usage to the source tree.)
    const usageTable = page.locator("table", {
      has: page.locator("caption", { hasText: "Component usage counts" }),
    });
    const rows = usageTable.locator("tbody tr");
    await expect(rows).toHaveCount(10);
    let total = 0;
    for (const row of await rows.all()) {
      // The row-key column renders as <th scope="row">, so each row
      // has exactly one <td>: the usage count.
      const count = Number(await row.locator("td").first().innerText());
      total += count;
    }
    expect(total).toBe(184);
    // Spot-check the largest row.
    await expect(
      usageTable.locator("tr", { hasText: "Button" }).locator("td").first(),
    ).toHaveText("51");
  });

  test("CSV export: header plus exactly 37 data rows (27 token + 10 component)", async ({
    page,
  }) => {
    const response = await page.request.get("/api/analytics.csv");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/csv");
    const body = await response.text();
    const lines = body.split("\n").filter((line) => line.length > 0);
    expect(lines[0]).toBe("section,token_or_component,used_or_count");
    const dataRows = lines.slice(1);
    expect(dataRows).toHaveLength(37);
    expect(
      dataRows.filter((line) => line.startsWith("token adoption,")),
    ).toHaveLength(27);
    expect(
      dataRows.filter((line) => line.startsWith("component usage,")),
    ).toHaveLength(10);
    expect(dataRows.join("\n")).toContain("component usage,Button,51");
    expect(dataRows.join("\n")).toContain("token adoption,color.surface.default,used");
  });
});

test.describe("Settings exports", () => {
  const EXPORTS = [
    { format: "css", check: ":root" },
    { format: "ts", check: "export const Color" },
    { format: "js", check: "Color" },
    { format: "json", check: '"color"' },
    { format: "swift", check: "public enum PrismTokens" },
    { format: "android-colors", check: "<resources>" },
    { format: "android-dimens", check: "<resources>" },
  ] as const;

  for (const { format, check } of EXPORTS) {
    test(`export ${format} returns 200 with real content`, async ({ page }) => {
      const response = await page.request.get(`/api/export/${format}`);
      expect(response.status()).toBe(200);
      const body = await response.text();
      expect(body.length).toBeGreaterThan(100);
      expect(body).toContain(check);
    });
  }

  test("settings page offers a real CSS download", async ({ page }) => {
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Settings — export" }),
    ).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("link", { name: "Download", exact: true })
      .first()
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("prism-tokens.css");
  });
});

test.describe("Accessibility page", () => {
  test("contrast table renders 102 checks and the live axe report is clean", async ({
    page,
  }) => {
    await page.goto("/accessibility");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("contrast-summary")).toContainText(
      "102 of 102 checks pass AA (4.5:1).",
    );
    await expect(page.getByTestId("contrast-summary")).toContainText(
      "34 pairs × 3 themes.",
    );
    await expect(
      page.getByText("0 violations across 10 components."),
    ).toBeVisible({ timeout: 60_000 });
  });
});

test.describe("Demo pages", () => {
  test("demo product renders with real metrics and system controls", async ({
    page,
  }) => {
    await page.goto("/demo");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Pulseboard — demo product" }),
    ).toBeVisible();
    await expect(page.getByText("85%", { exact: true }).first()).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Adoption progress" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Manage releases" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Releases", exact: true }),
    ).toBeVisible();
  });

  test("checkout demo renders with system components only", async ({
    page,
  }) => {
    await page.goto("/checkout");
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("heading", { name: "Prism Shop — checkout" }),
    ).toBeVisible();
    await expect(
      page.getByRole("table", { name: "Shopping cart" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue to shipping" }),
    ).toBeEnabled();
    await expect(page.getByText("Step 1 of 3: Cart")).toBeVisible();
  });

  test("sidebar navigation reaches every main page", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const nav = page.getByRole("navigation", { name: "Primary" });
    for (const [label, path] of [
      ["Tokens", "/tokens"],
      ["Components", "/components"],
      ["Themes", "/themes"],
      ["Analytics", "/analytics"],
      ["Marketplace", "/marketplace"],
      ["Accessibility", "/accessibility"],
      ["Demo product", "/demo"],
      ["Checkout demo", "/checkout"],
      ["Settings", "/settings"],
    ] as const) {
      await nav.getByRole("link", { name: label, exact: true }).click();
      await expect(page).toHaveURL(path);
      await expect(page.locator("main h1").first()).toBeVisible();
    }
  });
});
