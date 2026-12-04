/**
 * Adoption analytics — pure functions over the real token and
 * component data. Every headline number on /analytics (and the demo
 * metrics) comes from here, computed from a map of source-file
 * contents, so the result is deterministic and reproducible from the
 * repo state. The production loader (loadSourceFiles) reads the real
 * src/ tree; tests pass a fake file map.
 *
 * Token adoption: a semantic token counts as used when some source
 * file references it — either as its CSS variable (--color-...) or as
 * one of the Tailwind utilities the token maps to in globals.css
 * (bg-surface, text-ink, border-line, bg-brand, ...). The @theme
 * mapping block itself is excluded: it lists every token by
 * construction and would make adoption trivially 100%.
 * stem is derived from the token path: the trailing "default" is
 * dropped, and the root segment is aliased to the utility name
 * (surface -> surface, text -> ink, border -> line, interactive ->
 * brand). Dimension and primitive tokens are not adoption-tracked:
 * components reference semantic tokens only.
 *
 * Component usage: JSX usages (<Button, <Table, ...) counted across
 * the same file map. Toast has no JSX tag of its own — it is used via
 * <ToastProvider> and the useToast() hook, so both are counted.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { TokenEntry } from "./tokens";

export type SourceFileMap = Record<string, string>;

export type TokenAdoptionRow = {
  path: string;
  used: boolean;
};

export type TokenAdoption = {
  rows: TokenAdoptionRow[];
  usedCount: number;
  total: number;
  percent: number;
};

export type ComponentUsageRow = {
  name: string;
  count: number;
};

export type ThemeCoverageRow = {
  id: string;
  name: string;
  overrides: number;
  total: number;
  percent: number;
};

/** Components tracked for usage counts (the library's 10). */
export const TRACKED_COMPONENTS = [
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
] as const;

/** Root-segment alias: semantic group -> Tailwind utility stem. */
const ROOT_ALIAS: Record<string, string> = {
  surface: "surface",
  text: "ink",
  border: "line",
  interactive: "brand",
  success: "success",
  warning: "warning",
  danger: "danger",
  info: "info",
};

/**
 * Derive the Tailwind utility stem for a semantic colour token, e.g.
 * color.surface.default -> "surface", color.text.muted -> "ink-muted",
 * color.interactive.on -> "brand-on", color.success.text -> "success-text".
 */
export function tokenUtilityStem(path: string): string {
  const segments = path.split(".").slice(1); // drop the "color" root
  if (segments.length === 0) return "";
  const last = segments[segments.length - 1];
  const meaningful = last === "default" ? segments.slice(0, -1) : segments;
  if (meaningful.length === 0) return "";
  const [root, ...rest] = meaningful;
  const aliased = ROOT_ALIAS[root] ?? root;
  return [aliased, ...rest].join("-");
}

/** CSS variable name for a token path, e.g. --color-surface-default. */
export function tokenCssVariable(path: string): string {
  return `--${path.split(".").join("-")}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Search terms for one token: its CSS variable and its utilities. */
export function tokenSearchTerms(path: string): string[] {
  return [tokenCssVariable(path), tokenUtilityStem(path)];
}

const UTILITY_PREFIXES = [
  "bg",
  "text",
  "border",
  "ring",
  "outline",
  "divide",
  "decoration",
  "accent",
  "caret",
  "fill",
  "stroke",
  "from",
  "via",
  "to",
  "shadow",
];

/**
 * True when the combined source text references the token, either as
 * its CSS variable or as a Tailwind utility built from its stem.
 * The utility match requires a non-word character before the prefix
 * (so "hover:bg-brand" matches) and rejects a longer stem after it
 * (so "bg-surface" does not match "bg-surface-muted").
 */
export function isTokenUsed(path: string, source: string): boolean {
  if (source.includes(tokenCssVariable(path))) return true;
  const stem = tokenUtilityStem(path);
  if (!stem) return false;
  const pattern = new RegExp(
    `(?:^|[^A-Za-z0-9_-])(?:${UTILITY_PREFIXES.join("|")})-${escapeRegExp(stem)}(?![A-Za-z0-9_-])`,
  );
  return pattern.test(source);
}

export function computeTokenAdoption(
  semanticTokens: TokenEntry[],
  files: SourceFileMap,
): TokenAdoption {
  const combined = Object.values(files).join("\n");
  const rows = semanticTokens.map((token) => ({
    path: token.path,
    used: isTokenUsed(token.path, combined),
  }));
  const usedCount = rows.filter((row) => row.used).length;
  const total = rows.length;
  return {
    rows,
    usedCount,
    total,
    percent: total === 0 ? 0 : Math.round((usedCount / total) * 100),
  };
}

/** Count JSX usages of one component name in the combined source. */
export function countComponentUsage(name: string, source: string): number {
  if (name === "Toast") {
    const provider = source.match(/<ToastProvider(?=[\s/>])/g) ?? [];
    const hook = source.match(/useToast\(/g) ?? [];
    return provider.length + hook.length;
  }
  return (source.match(new RegExp(`<${name}(?=[\\s/>])`, "g")) ?? []).length;
}

export function computeComponentUsage(
  files: SourceFileMap,
  names: readonly string[] = TRACKED_COMPONENTS,
): ComponentUsageRow[] {
  const combined = Object.values(files).join("\n");
  return names.map((name) => ({
    name,
    count: countComponentUsage(name, combined),
  }));
}

export function computeThemeCoverage(
  semanticTotal: number,
  themes: Array<{ id: string; name: string; overrides: number }>,
): ThemeCoverageRow[] {
  return themes.map((theme) => ({
    id: theme.id,
    name: theme.name,
    overrides: theme.overrides,
    total: semanticTotal,
    percent:
      semanticTotal === 0
        ? 0
        : Math.round((theme.overrides / semanticTotal) * 100),
  }));
}

/**
 * Remove `@theme { ... }` blocks from a CSS file. The @theme block in
 * globals.css declares the token-to-utility mapping — it references
 * every semantic token by construction, so counting it as usage
 * would make adoption trivially 100%. What remains (the base layer,
 * real var() references) is genuine usage.
 */
export function stripThemeBlocks(css: string): string {
  let out = css;
  let at = out.indexOf("@theme");
  while (at !== -1) {
    const open = out.indexOf("{", at);
    if (open === -1) break;
    let depth = 0;
    let close = -1;
    for (let i = open; i < out.length; i += 1) {
      if (out[i] === "{") depth += 1;
      else if (out[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    if (close === -1) break;
    out = out.slice(0, at) + out.slice(close + 1);
    at = out.indexOf("@theme");
  }
  return out;
}

/**
 * Read the real source tree into a file map. Only hand-written
 * sources count: .tsx/.ts/.css under src/, excluding stories,
 * tests, and the generated tokens.css (generated output is not
 * usage). Paths are repo-relative (src/...) for stable output.
 */
export function loadSourceFiles(srcDir: string): SourceFileMap {
  const out: SourceFileMap = {};
  function walk(dir: string): void {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        if (entry === "__tests__") continue;
        walk(full);
        continue;
      }
      if (!/\.(tsx|ts|css)$/.test(entry)) continue;
      if (entry.endsWith(".stories.tsx")) continue;
      if (entry.endsWith(".test.tsx") || entry.endsWith(".test.ts")) continue;
      if (entry === "tokens.css") continue;
      const content = readFileSync(full, "utf8");
      out[relative(process.cwd(), full)] = entry.endsWith(".css")
        ? stripThemeBlocks(content)
        : content;
    }
  }
  walk(srcDir);
  return out;
}

/** CSV of exactly the rows the analytics page summarises. */
export function buildAnalyticsCsv(
  tokenAdoption: TokenAdoption,
  componentUsage: ComponentUsageRow[],
): string {
  const lines = [
    "section,token_or_component,used_or_count",
    ...tokenAdoption.rows.map(
      (row) => `token adoption,${row.path},${row.used ? "used" : "unused"}`,
    ),
    ...componentUsage.map(
      (row) => `component usage,${row.name},${row.count}`,
    ),
  ];
  return `${lines.join("\n")}\n`;
}
