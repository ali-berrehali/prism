/**
 * Contrast — the single home of the WCAG relative-luminance formula
 * and of the semantic text-on-fill pairs the system stands behind.
 *
 * Two views of the same truth:
 *  - resolveThemeColors() resolves the DTCG *sources* (primitives +
 *    semantic aliases + per-theme overrides) into per-theme hex maps,
 *    so the checker page can compute ratios from real token values.
 *  - The Vitest suite (src/lib/__tests__/contrast.test.ts) parses the
 *    *built* src/app/tokens.css and asserts the same pairs there, so a
 *    pipeline regression that changes an emitted value fails the build.
 * A third check in that suite asserts the two views agree.
 */

import primitivesColor from "../../tokens/primitives/color.json";
import semanticColor from "../../tokens/semantic/color.json";
import semanticDark from "../../tokens/semantic/color.dark.json";
import sunsetTheme from "../../tokens/themes/sunset.json";

export type ThemeId = "light" | "dark" | "sunset";
export const THEMES: ThemeId[] = ["light", "dark", "sunset"];

/** WCAG 2.2 relative luminance of a #rrggbb colour. */
export function luminance(hex: string): number {
  const c = hex.replace("#", "");
  const channel = (i: number) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

type TokenNode = {
  $type?: string;
  $value?: string | number;
  [key: string]: unknown;
};

/** Flatten a DTCG tree to path -> raw $value (references unresolved). */
function flatten(node: TokenNode, prefix: string, out: Map<string, string>): void {
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith("$")) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (
      typeof value === "object" &&
      value !== null &&
      "$value" in value &&
      typeof (value as TokenNode).$value !== "undefined"
    ) {
      out.set(path, String((value as TokenNode).$value));
    } else if (typeof value === "object" && value !== null) {
      flatten(value as TokenNode, path, out);
    }
  }
}

const PRIMITIVES = new Map<string, string>();
flatten(primitivesColor as TokenNode, "", PRIMITIVES);

/** Resolve one {path} reference against the primitives. Primitive values are literal hex, so a reference resolves in one step; an unknown path is a token authoring error and throws. */
export function resolveValue(raw: string): string {
  if (raw.startsWith("{") && raw.endsWith("}")) {
    const path = raw.slice(1, -1);
    const next = PRIMITIVES.get(path);
    if (next === undefined) throw new Error(`Unresolvable token reference: {${path}}`);
    return next;
  }
  return raw;
}

function mergeTheme(base: Map<string, string>, overrides: TokenNode): Map<string, string> {
  const merged = new Map(base);
  const over = new Map<string, string>();
  flatten(overrides, "", over);
  for (const [path, raw] of over) merged.set(path, raw);
  return merged;
}

/**
 * Resolve every semantic colour token to a hex value per theme.
 * Keys are the CSS variable names without the leading "--"
 * (e.g. "color-text-default"), matching src/app/tokens.css.
 */
export function resolveThemeColors(): Record<ThemeId, Record<string, string>> {
  const light = new Map<string, string>();
  flatten(semanticColor as TokenNode, "", light);
  const themes: Record<ThemeId, Map<string, string>> = {
    light,
    dark: mergeTheme(light, semanticDark as TokenNode),
    sunset: mergeTheme(light, sunsetTheme as TokenNode),
  };
  const out = {} as Record<ThemeId, Record<string, string>>;
  for (const theme of THEMES) {
    out[theme] = {};
    for (const [path, raw] of themes[theme]) {
      out[theme][path.replaceAll(".", "-")] = resolveValue(raw);
    }
  }
  return out;
}

/**
 * Every text-on-fill pair the system stands behind, with the design
 * intent that makes the pairing a real candidate (not every cartesian
 * combination is one — white `on` text on a white surface, or
 * success text on a warning fill, is never a rendered combination,
 * so asserting on it would be testing a combination the system
 * forbids by construction).
 *
 *  - text-default: body text on any surface and inside muted tone regions.
 *  - text-muted: secondary text on surfaces (Badge neutral renders it
 *    on surface-raised, so that pair is in scope).
 *  - text-inverse: text on filled interactive surfaces only — the
 *    primary fill and its hover state. It is not defined for danger
 *    (danger has its own dedicated `danger-on` token, which is what
 *    the danger button renders) or for success/warning/info fills,
 *    which have no filled-button form.
 *  - *-on: text on its own *-default fill only (interactive also on
 *    its hover fill, the pressed/hover button state).
 *  - *-text: tone text on its own *-muted fill and on any surface
 *    (a tone message on a card, for example).
 */
export type ContrastPair = {
  fg: string;
  bg: string;
  intent: string;
};

export const CONTRAST_PAIRS: ContrastPair[] = [
  { fg: "color-text-default", bg: "color-surface-default", intent: "Body text on the default surface." },
  { fg: "color-text-default", bg: "color-surface-muted", intent: "Body text on a muted surface." },
  { fg: "color-text-default", bg: "color-surface-raised", intent: "Body text on a raised surface." },
  { fg: "color-text-default", bg: "color-success-muted", intent: "Body text inside a muted success region." },
  { fg: "color-text-default", bg: "color-warning-muted", intent: "Body text inside a muted warning region." },
  { fg: "color-text-default", bg: "color-danger-muted", intent: "Body text inside a muted danger region." },
  { fg: "color-text-default", bg: "color-info-muted", intent: "Body text inside a muted info region." },
  { fg: "color-text-muted", bg: "color-surface-default", intent: "Secondary text on the default surface." },
  { fg: "color-text-muted", bg: "color-surface-muted", intent: "Secondary text on a muted surface." },
  { fg: "color-text-muted", bg: "color-surface-raised", intent: "Secondary text on a raised surface (Badge neutral)." },
  { fg: "color-text-inverse", bg: "color-interactive-default", intent: "Inverse text on the primary fill." },
  { fg: "color-text-inverse", bg: "color-interactive-hover", intent: "Inverse text on the hover fill." },
  { fg: "color-interactive-on", bg: "color-interactive-default", intent: "Primary button label." },
  { fg: "color-interactive-on", bg: "color-interactive-hover", intent: "Primary button label, hover state." },
  { fg: "color-danger-on", bg: "color-danger-default", intent: "Danger button label." },
  { fg: "color-success-on", bg: "color-success-default", intent: "Label on a filled success surface." },
  { fg: "color-warning-on", bg: "color-warning-default", intent: "Label on a filled warning surface." },
  { fg: "color-info-on", bg: "color-info-default", intent: "Label on a filled info surface." },
  { fg: "color-success-text", bg: "color-success-muted", intent: "Success tone text (Badge/Toast)." },
  { fg: "color-success-text", bg: "color-surface-default", intent: "Success message on a card surface." },
  { fg: "color-success-text", bg: "color-surface-muted", intent: "Success message on a muted surface." },
  { fg: "color-success-text", bg: "color-surface-raised", intent: "Success message on a raised surface." },
  { fg: "color-warning-text", bg: "color-warning-muted", intent: "Warning tone text (Badge/Toast)." },
  { fg: "color-warning-text", bg: "color-surface-default", intent: "Warning message on a card surface." },
  { fg: "color-warning-text", bg: "color-surface-muted", intent: "Warning message on a muted surface." },
  { fg: "color-warning-text", bg: "color-surface-raised", intent: "Warning message on a raised surface." },
  { fg: "color-danger-text", bg: "color-danger-muted", intent: "Danger tone text (Badge/Toast)." },
  { fg: "color-danger-text", bg: "color-surface-default", intent: "Danger message on a card surface." },
  { fg: "color-danger-text", bg: "color-surface-muted", intent: "Danger message on a muted surface." },
  { fg: "color-danger-text", bg: "color-surface-raised", intent: "Danger message on a raised surface." },
  { fg: "color-info-text", bg: "color-info-muted", intent: "Info tone text (Badge/Toast)." },
  { fg: "color-info-text", bg: "color-surface-default", intent: "Info message on a card surface." },
  { fg: "color-info-text", bg: "color-surface-muted", intent: "Info message on a muted surface." },
  { fg: "color-info-text", bg: "color-surface-raised", intent: "Info message on a raised surface." },
];

/** AA threshold for normal text (WCAG 2.2). */
export const AA_RATIO = 4.5;

/** Compute the ratio for every pair in every theme. */
export function computeContrastTable(
  themes: Record<ThemeId, Record<string, string>>,
): Array<ContrastPair & { ratios: Record<ThemeId, number> }> {
  return CONTRAST_PAIRS.map((pair) => {
    const ratios = {} as Record<ThemeId, number>;
    for (const theme of THEMES) {
      ratios[theme] = contrastRatio(themes[theme][pair.fg], themes[theme][pair.bg]);
    }
    return { ...pair, ratios };
  });
}
