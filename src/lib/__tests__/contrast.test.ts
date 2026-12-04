/**
 * Full contrast coverage — every semantic text-on-fill pair the system
 * stands behind (src/lib/contrast.ts CONTRAST_PAIRS), in all three
 * themes, computed from the BUILT src/app/tokens.css. No pair may sit
 * below WCAG 2.2 AA (4.5:1); there is no known-gaps registry, because
 * the Phase 3 token fixes closed the last three gaps (see docs/A11Y.md).
 * A second test cross-checks the resolved token *sources* against the
 * built CSS, so a pipeline drift fails here too.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AA_RATIO,
  CONTRAST_PAIRS,
  THEMES,
  computeContrastTable,
  contrastRatio,
  resolveThemeColors,
  resolveValue,
  type ThemeId,
} from "../contrast";

const CSS_PATH = join(process.cwd(), "src/app/tokens.css");

type ThemeVars = Record<string, string>;

function parseThemes(css: string): Record<string, ThemeVars> {
  const themes: Record<string, ThemeVars> = {};
  const blockPattern = /(?::root|\[data-theme="(dark|sunset)"\])\s*\{([^}]*)\}/g;
  for (const match of css.matchAll(blockPattern)) {
    const theme = match[1] ?? "light";
    const vars: ThemeVars = {};
    for (const v of match[2].matchAll(/--([\w-]+):\s*([^;]+);/g)) {
      vars[v[1]] = v[2].trim();
    }
    themes[theme] = vars;
  }
  return themes;
}

const css = readFileSync(CSS_PATH, "utf8");
const built = parseThemes(css);

describe("contrast — every semantic pair in every theme", () => {
  it(`all ${CONTRAST_PAIRS.length} pairs reach AA (${AA_RATIO}:1) in all 3 themes`, () => {
    const failures: string[] = [];
    for (const theme of THEMES) {
      for (const { fg, bg } of CONTRAST_PAIRS) {
        const ratio = contrastRatio(built[theme][fg], built[theme][bg]);
        if (ratio < AA_RATIO) {
          failures.push(`${theme}: ${fg} on ${bg} = ${ratio.toFixed(2)}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("the three former gaps now pass in every theme", () => {
    const gaps: Array<[string, string]> = [
      ["color-success-on", "color-success-default"],
      ["color-warning-on", "color-warning-default"],
      ["color-info-on", "color-info-default"],
    ];
    for (const theme of THEMES) {
      for (const [fg, bg] of gaps) {
        expect(contrastRatio(built[theme][fg], built[theme][bg])).toBeGreaterThanOrEqual(
          AA_RATIO,
        );
      }
    }
    // Exact values guard against silent token drift in either direction.
    expect(contrastRatio(built.light["color-success-on"], built.light["color-success-default"])).toBeCloseTo(5.35, 1);
    expect(contrastRatio(built.light["color-warning-on"], built.light["color-warning-default"])).toBeCloseTo(6.33, 1);
    expect(contrastRatio(built.light["color-info-on"], built.light["color-info-default"])).toBeCloseTo(4.93, 1);
  });

  it("resolved token sources agree with the built CSS", () => {
    const resolved = resolveThemeColors();
    const mismatches: string[] = [];
    for (const theme of THEMES) {
      for (const [key, value] of Object.entries(resolved[theme as ThemeId])) {
        if (!key.startsWith("color-")) continue;
        if (built[theme][key] !== value) {
          mismatches.push(`${theme}: ${key} source=${value} built=${built[theme][key]}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("resolveValue resolves references, passes literals through, and throws on unknown paths", () => {
    expect(resolveValue("{color.neutral.900}")).toBe("#0f172a");
    expect(resolveValue("#fff7ed")).toBe("#fff7ed");
    expect(() => resolveValue("{color.nope.999}")).toThrow(
      "Unresolvable token reference: {color.nope.999}",
    );
  });

  it("computeContrastTable returns one row per pair with a ratio per theme", () => {
    const table = computeContrastTable(resolveThemeColors());
    expect(table).toHaveLength(CONTRAST_PAIRS.length);
    for (const row of table) {
      expect(Object.keys(row.ratios).sort()).toEqual(["dark", "light", "sunset"]);
      for (const theme of THEMES) {
        expect(row.ratios[theme]).toBeGreaterThanOrEqual(AA_RATIO);
      }
    }
    const success = table.find(
      (row) => row.fg === "color-success-on" && row.bg === "color-success-default",
    );
    expect(success?.ratios.light).toBeCloseTo(5.35, 1);
  });
});
