/**
 * Analytics tests — pure functions over a fake file map, plus the
 * real loader against a temporary source tree. The headline numbers
 * must be reproducible from the repo state, never hardcoded.
 */
import { describe, expect, it } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  buildAnalyticsCsv,
  computeComponentUsage,
  computeThemeCoverage,
  computeTokenAdoption,
  countComponentUsage,
  isTokenUsed,
  loadSourceFiles,
  stripThemeBlocks,
  tokenCssVariable,
  tokenUtilityStem,
} from "../analytics";
import type { TokenEntry } from "../tokens";

const SEMANTIC: TokenEntry[] = [
  { path: "color.surface.default", type: "color", value: "{color.neutral.0}" },
  { path: "color.surface.muted", type: "color", value: "{color.neutral.50}" },
  { path: "color.text.default", type: "color", value: "{color.neutral.900}" },
  { path: "color.text.muted", type: "color", value: "{color.neutral.600}" },
  { path: "color.interactive.default", type: "color", value: "{color.violet.500}" },
  { path: "color.interactive.on", type: "color", value: "{color.neutral.0}" },
  { path: "color.success.text", type: "color", value: "{color.emerald.700}" },
];

const FILES = {
  "src/components/ui/Button.tsx":
    'className="bg-brand text-brand-on hover:bg-brand-hover"',
  "src/components/ui/Badge.tsx":
    'className="bg-success-muted text-success-text"',
  "src/app/page.tsx":
    '<Button>Save</Button><Badge tone="success">Live</Badge><Card>Hi</Card>',
  "src/app/globals.css":
    "--color-surface-default: var(--color-neutral-0); --color-text-default: #111;",
};

import { getAnalytics } from "../analytics-data";

describe("getAnalytics (real repo state)", () => {
  it("is deterministic and matches the known token/component counts", () => {
    const first = getAnalytics();
    const second = getAnalytics();
    expect(second).toEqual(first);
    expect(first.adoption.total).toBe(27);
    expect(first.adoption.percent).toBeGreaterThanOrEqual(0);
    expect(first.adoption.percent).toBeLessThanOrEqual(100);
    expect(first.usage).toHaveLength(10);
    expect(first.componentTotal).toBe(10);
    expect(first.componentsInUse).toBeGreaterThan(0);
    expect(first.themeCount).toBe(5);
    expect(first.coverage.map((row) => row.id)).toEqual([
      "light",
      "dark",
      "sunset",
      "ocean",
      "forest",
    ]);
  });
});

describe("tokenUtilityStem", () => {
  it("handles a bare root path", () => {
    expect(tokenUtilityStem("color")).toBe("");
  });

  it("derives stems from token paths", () => {
    expect(tokenUtilityStem("color.surface.default")).toBe("surface");
    expect(tokenUtilityStem("color.surface.muted")).toBe("surface-muted");
    expect(tokenUtilityStem("color.text.default")).toBe("ink");
    expect(tokenUtilityStem("color.text.muted")).toBe("ink-muted");
    expect(tokenUtilityStem("color.border.strong")).toBe("line-strong");
    expect(tokenUtilityStem("color.interactive.on")).toBe("brand-on");
    expect(tokenUtilityStem("color.success.text")).toBe("success-text");
  });

  it("names the CSS variable from the path", () => {
    expect(tokenCssVariable("color.surface.default")).toBe(
      "--color-surface-default",
    );
  });
});

describe("isTokenUsed", () => {
  it("matches a utility class and a CSS variable", () => {
    expect(isTokenUsed("color.interactive.default", FILES["src/components/ui/Button.tsx"])).toBe(true);
    expect(isTokenUsed("color.surface.default", FILES["src/app/globals.css"])).toBe(true);
    expect(isTokenUsed("color.success.text", FILES["src/components/ui/Badge.tsx"])).toBe(true);
  });

  it("does not match a longer stem (bg-surface must not match surface-muted)", () => {
    expect(isTokenUsed("color.surface.default", "bg-surface-muted")).toBe(false);
    expect(isTokenUsed("color.surface.muted", "bg-surface-muted")).toBe(true);
  });

  it("matches prefixed utilities like hover:bg-brand", () => {
    expect(isTokenUsed("color.interactive.default", "hover:bg-brand")).toBe(true);
    expect(isTokenUsed("color.text.muted", "text-ink")).toBe(false);
  });

  it("returns false for an unused token", () => {
    expect(isTokenUsed("color.interactive.on", "bg-brand text-ink")).toBe(false);
  });
});

describe("computeTokenAdoption", () => {
  it("counts used vs total and rounds the percent", () => {
    const result = computeTokenAdoption(SEMANTIC, FILES);
    expect(result.total).toBe(7);
    expect(result.usedCount).toBe(5);
    expect(result.percent).toBe(71);
    expect(result.rows.find((r) => r.path === "color.surface.default")?.used).toBe(true);
    expect(result.rows.find((r) => r.path === "color.text.muted")?.used).toBe(false);
    expect(result.rows.find((r) => r.path === "color.interactive.on")?.used).toBe(true);
  });

  it("handles an empty token list", () => {
    expect(computeTokenAdoption([], FILES)).toEqual({
      rows: [],
      usedCount: 0,
      total: 0,
      percent: 0,
    });
  });
});

describe("countComponentUsage / computeComponentUsage", () => {
  it("counts JSX tags and ignores closing tags", () => {
    const source = "<Button>One</Button><Button>Two</Button><Badge>x</Badge>";
    expect(countComponentUsage("Button", source)).toBe(2);
    expect(countComponentUsage("Badge", source)).toBe(1);
    expect(countComponentUsage("Table", source)).toBe(0);
  });

  it("counts Toast via provider and hook", () => {
    const source = "<ToastProvider><Demo /></ToastProvider> const { toast } = useToast();";
    expect(countComponentUsage("Toast", source)).toBe(2);
  });

  it("counts every tracked component across the file map", () => {
    const rows = computeComponentUsage(FILES);
    expect(rows).toHaveLength(10);
    expect(rows.find((r) => r.name === "Button")?.count).toBe(1);
    expect(rows.find((r) => r.name === "Card")?.count).toBe(1);
    expect(rows.find((r) => r.name === "Table")?.count).toBe(0);
  });
});

describe("computeThemeCoverage", () => {
  it("computes override percent per theme", () => {
    const rows = computeThemeCoverage(27, [
      { id: "light", name: "Light", overrides: 0 },
      { id: "dark", name: "Dark", overrides: 19 },
      { id: "sunset", name: "Sunset", overrides: 11 },
    ]);
    expect(rows[0].percent).toBe(0);
    expect(rows[1].percent).toBe(70);
    expect(rows[2].percent).toBe(41);
  });
});

describe("stripThemeBlocks", () => {
  it("removes @theme mappings but keeps base-layer usage", () => {
    const css = [
      "@theme {",
      "  --color-success-on: var(--color-success-on);",
      "  --color-brand: var(--color-interactive-default);",
      "}",
      "@layer base {",
      "  body { background-color: var(--color-surface-default); }",
      "}",
    ].join("\n");
    const stripped = stripThemeBlocks(css);
    expect(stripped).not.toContain("--color-success-on");
    expect(stripped).not.toContain("--color-interactive-default");
    expect(stripped).toContain("--color-surface-default");
    expect(isTokenUsed("color.success.on", stripped)).toBe(false);
    expect(isTokenUsed("color.surface.default", stripped)).toBe(true);
  });
});

describe("loadSourceFiles", () => {
  it("reads .tsx/.ts/.css and skips stories, tests and tokens.css", () => {
    const root = join(tmpdir(), `prism-analytics-${Date.now()}`);
    mkdirSync(join(root, "src"), { recursive: true });
    mkdirSync(join(root, "src", "__tests__"), { recursive: true });
    mkdirSync(join(root, "src", "nested"), { recursive: true });
    writeFileSync(join(root, "src", "a.tsx"), "<Button />");
    writeFileSync(join(root, "src", "b.stories.tsx"), "<Button />");
    writeFileSync(join(root, "src", "c.test.ts"), "<Button />");
    writeFileSync(join(root, "src", "tokens.css"), "--color-brand: red;");
    writeFileSync(join(root, "src", "notes.md"), "<Button />");
    writeFileSync(join(root, "src", "__tests__", "d.tsx"), "<Button />");
    writeFileSync(join(root, "src", "nested", "e.ts"), "export {};");
    try {
      const files = loadSourceFiles(join(root, "src"));
      expect(Object.keys(files)).toHaveLength(2);
      expect(Object.values(files)).toContain("<Button />");
      expect(Object.values(files)).toContain("export {};");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("buildAnalyticsCsv", () => {
  it("emits one row per token and per component", () => {
    const adoption = computeTokenAdoption(SEMANTIC, FILES);
    const usage = computeComponentUsage(FILES);
    const csv = buildAnalyticsCsv(adoption, usage);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("section,token_or_component,used_or_count");
    expect(lines).toHaveLength(1 + 7 + 10);
    expect(csv).toContain("token adoption,color.surface.default,used");
    expect(csv).toContain("component usage,Button,1");
  });
});
