/**
 * Theme validator tests — valid themes pass; unknown keys, bad
 * colours, and bad references fail with errors naming the bad key.
 */
import { describe, expect, it } from "vitest";
import { validateTheme } from "../theme-validator";

const SEMANTIC = [
  "color.surface.default",
  "color.surface.muted",
  "color.text.default",
  "color.interactive.default",
  "color.interactive.on",
];

const REFERENCES = [
  ...SEMANTIC,
  "color.sky.500",
  "color.sky.700",
  "color.neutral.0",
];

const VALID = {
  $description: "A fine theme.",
  color: {
    surface: {
      default: { $type: "color", $value: "{color.sky.500}" },
    },
    text: {
      default: { $type: "color", $value: "#0c4a6e" },
    },
    interactive: {
      default: { $type: "color", $value: "{color.sky.700}" },
      on: { $type: "color", $value: "{color.neutral.0}" },
    },
  },
};

describe("validateTheme", () => {
  it("accepts a valid theme", () => {
    const result = validateTheme(VALID, SEMANTIC, REFERENCES);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it("rejects an unknown token key and names it", () => {
    const bad = {
      color: {
        surface: {
          default: { $type: "color", $value: "#f0f9ff" },
          sparkle: { $type: "color", $value: "#ffffff" },
        },
      },
    };
    const result = validateTheme(bad, SEMANTIC, REFERENCES);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("color.surface.sparkle");
  });

  it("rejects a bad colour value and names the key", () => {
    const bad = {
      color: {
        text: { default: { $type: "color", $value: "skyblue" } },
      },
    };
    const result = validateTheme(bad, SEMANTIC, REFERENCES);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("color.text.default");
  });

  it("rejects a bad reference and names the key", () => {
    const bad = {
      color: {
        interactive: { default: { $type: "color", $value: "{color.nope.500}" } },
      },
    };
    const result = validateTheme(bad, SEMANTIC, REFERENCES);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("color.interactive.default");
    expect(result.errors.join(" ")).toContain("color.nope.500");
  });

  it("rejects a non-object, an empty theme, and a wrong $type", () => {
    expect(validateTheme("nope", SEMANTIC, REFERENCES).valid).toBe(false);
    expect(validateTheme({}, SEMANTIC, REFERENCES).valid).toBe(false);
    expect(validateTheme({ color: {} }, SEMANTIC, REFERENCES).valid).toBe(false);
    const wrongType = {
      color: {
        surface: { default: { $type: "dimension", $value: "#ffffff" } },
      },
    };
    const result = validateTheme(wrongType, SEMANTIC, REFERENCES);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("color.surface.default");
  });

  it("rejects a non-string value", () => {
    const bad = {
      color: { surface: { default: { $type: "color", $value: 42 } } },
    };
    const result = validateTheme(bad, SEMANTIC, REFERENCES);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("color.surface.default");
  });
});
