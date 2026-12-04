/**
 * Token loader for server components. Imports the DTCG JSON sources
 * directly and flattens them into rows the Token Studio can render.
 * Keys starting with "$" (like $description) are metadata, not tokens.
 */

import primitivesColor from "../../tokens/primitives/color.json";
import primitivesDimension from "../../tokens/primitives/dimension.json";
import semanticColor from "../../tokens/semantic/color.json";
import semanticDark from "../../tokens/semantic/color.dark.json";
import sunsetTheme from "../../tokens/themes/sunset.json";
import oceanTheme from "../../tokens/themes/ocean.json";
import forestTheme from "../../tokens/themes/forest.json";

export type TokenEntry = {
  path: string;
  type: string;
  value: string;
};

export type TokenNode = {
  $type?: string;
  $value?: string | number;
  [key: string]: unknown;
};

function flatten(node: TokenNode, prefix: string, out: TokenEntry[]): void {
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith("$")) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (
      typeof value === "object" &&
      value !== null &&
      "$value" in value &&
      typeof (value as TokenNode).$value !== "undefined"
    ) {
      const token = value as TokenNode;
      out.push({
        path,
        type: String(token.$type ?? "unknown"),
        value: String(token.$value),
      });
    } else if (typeof value === "object" && value !== null) {
      flatten(value as TokenNode, path, out);
    }
  }
}

export function tokenRows(node: TokenNode): TokenEntry[] {
  const rows: TokenEntry[] = [];
  flatten(node, "", rows);
  return rows;
}

export const PRIMITIVE_COLORS = tokenRows(primitivesColor as TokenNode);
export const SEMANTIC_COLORS = tokenRows(semanticColor as TokenNode);
export const DARK_OVERRIDES = tokenRows(semanticDark as TokenNode);
export const SUNSET_OVERRIDES = tokenRows(sunsetTheme as TokenNode);
export const OCEAN_OVERRIDES = tokenRows(oceanTheme as TokenNode);
export const FOREST_OVERRIDES = tokenRows(forestTheme as TokenNode);
export const DIMENSIONS = tokenRows(primitivesDimension as TokenNode);

export const TOKEN_TOTAL =
  PRIMITIVE_COLORS.length + DIMENSIONS.length + SEMANTIC_COLORS.length;
