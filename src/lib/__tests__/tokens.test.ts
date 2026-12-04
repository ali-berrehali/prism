/**
 * Token tests — run against the BUILT artifact (src/app/tokens.css),
 * not the sources, so they catch pipeline regressions. Contrast is
 * computed with the WCAG 2.2 relative-luminance formula; every pair
 * the components actually render must reach 4.5:1 (AA, normal text).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TOKEN_TOTAL } from "../tokens";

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

function luminance(hex: string): number {
  const c = hex.replace("#", "");
  const channel = (i: number) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

export function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const css = readFileSync(CSS_PATH, "utf8");
const themes = parseThemes(css);

/** Foreground/background token pairs the components actually render. */
const RENDERED_PAIRS: Array<[string, string]> = [
  ["color-text-default", "color-surface-default"],
  ["color-text-muted", "color-surface-default"],
  ["color-text-default", "color-surface-muted"],
  ["color-text-default", "color-surface-raised"],
  ["color-text-muted", "color-surface-muted"],
  ["color-interactive-on", "color-interactive-default"],
  ["color-danger-on", "color-danger-default"],
  ["color-success-text", "color-success-muted"],
  ["color-warning-text", "color-warning-muted"],
  ["color-danger-text", "color-danger-muted"],
  ["color-info-text", "color-info-muted"],
];

describe("token pipeline output", () => {
  it("emits all three themes with the same variable set", () => {
    expect(Object.keys(themes).sort()).toEqual(["dark", "light", "sunset"]);
    const lightKeys = Object.keys(themes.light).sort();
    expect(lightKeys.length).toBe(109);
    expect(Object.keys(themes.dark).sort()).toEqual(lightKeys);
    expect(Object.keys(themes.sunset).sort()).toEqual(lightKeys);
  });

  it("dark and sunset overrides actually change values", () => {
    expect(themes.dark["color-interactive-default"]).not.toBe(
      themes.light["color-interactive-default"],
    );
    expect(themes.dark["color-interactive-on"]).toBe("#0f172a");
    expect(themes.sunset["color-interactive-default"]).toBe("#e11d48");
    expect(themes.dark["color-surface-default"]).toBe("#0f172a");
  });

  it("token source count matches the built output", () => {
    expect(TOKEN_TOTAL).toBe(109);
  });

  it("every rendered pair reaches WCAG 2.2 AA (4.5:1) in every theme", () => {
    const failures: string[] = [];
    for (const [theme, vars] of Object.entries(themes)) {
      for (const [fg, bg] of RENDERED_PAIRS) {
        const ratio = contrastRatio(vars[fg], vars[bg]);
        if (ratio < 4.5) failures.push(`${theme}: ${fg} on ${bg} = ${ratio.toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
