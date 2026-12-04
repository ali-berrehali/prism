/**
 * Marketplace tests — reference resolution, CSS rendering, and
 * stored-theme parsing. Nothing here touches the DOM.
 */
import { describe, expect, it } from "vitest";
import {
  parseStoredTheme,
  resolveThemeVariables,
  themeVariablesCss,
} from "../marketplace";
import type { TokenEntry } from "../tokens";

const PRIMITIVES: TokenEntry[] = [
  { path: "color.sky.700", type: "color", value: "#0369a1" },
  { path: "color.sky.900", type: "color", value: "#0c4a6e" },
  { path: "color.neutral.0", type: "color", value: "#ffffff" },
];

const SEMANTIC: TokenEntry[] = [
  { path: "color.surface.default", type: "color", value: "{color.neutral.0}" },
];

const OVERRIDES: TokenEntry[] = [
  { path: "color.interactive.default", type: "color", value: "{color.sky.700}" },
  { path: "color.surface.default", type: "color", value: "#f0f9ff" },
  { path: "color.text.default", type: "color", value: "{color.sky.900}" },
];

describe("resolveThemeVariables", () => {
  it("resolves references to hex and keeps direct hex values", () => {
    const vars = resolveThemeVariables(OVERRIDES, PRIMITIVES, SEMANTIC);
    expect(vars).toEqual({
      "--color-interactive-default": "#0369a1",
      "--color-surface-default": "#f0f9ff",
      "--color-text-default": "#0c4a6e",
    });
  });

  it("drops unresolvable references", () => {
    const vars = resolveThemeVariables(
      [{ path: "color.surface.default", type: "color", value: "{color.nope.100}" }],
      PRIMITIVES,
      SEMANTIC,
    );
    expect(vars).toEqual({});
  });
});

describe("themeVariablesCss", () => {
  it("renders a :root rule with every variable", () => {
    const css = themeVariablesCss({
      "--color-surface-default": "#f0f9ff",
      "--color-interactive-default": "#0369a1",
    });
    expect(css).toBe(
      ":root{--color-surface-default:#f0f9ff;--color-interactive-default:#0369a1;}",
    );
  });
});

describe("parseStoredTheme", () => {
  it("parses a stored theme and rejects corrupt input", () => {
    const stored = JSON.stringify({
      id: "ocean",
      name: "Ocean",
      variables: { "--color-surface-default": "#f0f9ff" },
    });
    expect(parseStoredTheme(stored)?.name).toBe("Ocean");
    expect(parseStoredTheme(null)).toBeNull();
    expect(parseStoredTheme("not json")).toBeNull();
    expect(parseStoredTheme(JSON.stringify({ id: "ocean" }))).toBeNull();
  });
});
