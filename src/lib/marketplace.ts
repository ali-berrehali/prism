/**
 * Theme marketplace — built-in community themes plus the pure
 * helpers that turn a theme JSON (semantic overrides) into the CSS
 * variables the browser applies. Values are resolved against the
 * primitive and semantic token values, so {references} become real
 * hex colours; nothing from a theme file is ever executed.
 */

import type { TokenEntry } from "./tokens";

export type MarketplaceThemeMeta = {
  id: string;
  name: string;
  author: string;
  description: string;
  overrides: TokenEntry[];
};

/** localStorage key for the one explicitly applied marketplace theme. */
export const MARKETPLACE_STORAGE_KEY = "ds-marketplace-theme";
/** id of the <style> element that carries a previewed/applied theme. */
export const MARKETPLACE_STYLE_ID = "marketplace-theme";
/** Event fired when a marketplace theme is applied or removed. */
export const MARKETPLACE_EVENT = "ds-marketplace-change";

export type StoredMarketplaceTheme = {
  id: string;
  name: string;
  /** CSS variable name -> resolved hex colour. */
  variables: Record<string, string>;
};

function cssVariableName(path: string): string {
  return `--${path.split(".").join("-")}`;
}

/**
 * Resolve theme override values to hex colours. A {reference} is
 * looked up in the primitive + semantic token values (which are
 * themselves hex or references); resolution repeats until no
 * references remain, so chained references work. Unresolvable values
 * are dropped — the validator rejects them before this runs.
 */
export function resolveThemeVariables(
  overrides: TokenEntry[],
  primitives: TokenEntry[],
  semantic: TokenEntry[],
): Record<string, string> {
  const lookup = new Map<string, string>();
  for (const token of [...primitives, ...semantic]) {
    lookup.set(token.path, token.value);
  }
  const out: Record<string, string> = {};
  for (const token of overrides) {
    let value = token.value;
    for (let step = 0; step < 10; step += 1) {
      const match = /^\{([a-z0-9]+(?:\.[a-z0-9]+)*)\}$/.exec(value);
      if (!match) break;
      const next = lookup.get(match[1]);
      if (next === undefined) {
        value = "";
        break;
      }
      value = next;
    }
    if (value) out[cssVariableName(token.path)] = value;
  }
  return out;
}

/** Render resolved variables as a :root rule for a <style> element. */
export function themeVariablesCss(variables: Record<string, string>): string {
  const declarations = Object.entries(variables)
    .map(([name, value]) => `${name}:${value};`)
    .join("");
  return `:root{${declarations}}`;
}

/** Parse a stored marketplace theme; null when absent or corrupt. */
export function parseStoredTheme(raw: string | null): StoredMarketplaceTheme | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredMarketplaceTheme>;
    if (
      typeof parsed.id !== "string" ||
      typeof parsed.name !== "string" ||
      typeof parsed.variables !== "object" ||
      parsed.variables === null
    ) {
      return null;
    }
    return {
      id: parsed.id,
      name: parsed.name,
      variables: parsed.variables as Record<string, string>,
    };
  } catch {
    return null;
  }
}
