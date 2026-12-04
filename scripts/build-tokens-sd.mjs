/**
 * Style Dictionary pipeline (v4, DTCG-native) — the real token compiler.
 *
 * Reads the same DTCG JSON sources in tokens/ as the hand-written
 * compiler and emits, per theme (light / dark / sunset):
 *
 *   - CSS variables  -> build/style-dictionary/css/variables[.dark|.sunset].css
 *   - TypeScript constants -> build/style-dictionary/ts/tokens.ts (light)
 *   - JavaScript ES6 constants -> build/style-dictionary/js/tokens.js (light)
 *   - JSON (nested)  -> build/style-dictionary/json/tokens.json (light)
 *   - iOS Swift enum -> build/style-dictionary/ios/PrismTokens.swift (light)
 *   - Android resources -> build/style-dictionary/android/{colors,dimens}.xml (light)
 *
 * The three CSS outputs are then concatenated (with a header) into
 * src/app/tokens.css, which the app imports — :root for light, and one
 * [data-theme="..."] block per extra theme. That keeps one source of
 * truth: tokens/ -> Style Dictionary -> every platform + the app.
 *
 * The original hand-written compiler (scripts/build-tokens.mjs) stays
 * in the repo as the offline fallback: `npm run tokens:legacy`.
 *
 * Usage: npm run tokens
 */

import StyleDictionary from "style-dictionary";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const BASE_SOURCES = [
  "tokens/primitives/**/*.json",
  "tokens/semantic/color.json",
];

const THEMES = [
  { name: "light", sources: BASE_SOURCES, selector: ":root", cssFile: "variables.css" },
  {
    name: "dark",
    sources: [...BASE_SOURCES, "tokens/semantic/color.dark.json"],
    selector: '[data-theme="dark"]',
    cssFile: "variables.dark.css",
  },
  {
    name: "sunset",
    sources: [...BASE_SOURCES, "tokens/themes/sunset.json"],
    selector: '[data-theme="sunset"]',
    cssFile: "variables.sunset.css",
  },
];

const isColor = (token) => token.$type === "color";
const isDimension = (token) => token.$type === "dimension";

/**
 * Prism dimension tokens are authored in px ("24px"), but Style
 * Dictionary's built-in native transforms assume rem input and scale
 * by 16 (24px -> 384dp). These custom transforms treat the number as
 * px: 1px = 1dp / 1pt at the mdpi baseline, font sizes in sp.
 */
const isFontSizeToken = (token) => token.path?.join(".").startsWith("font.size");

const pxNumber = (token) => {
  const value = token.$value ?? token.value;
  const parsed = parseFloat(value);
  if (Number.isNaN(parsed)) throw new Error(`Bad dimension value: ${value}`);
  return parsed;
};

const customTransforms = {
  "size/pxToAndroid": {
    type: "value",
    filter: isDimension,
    transform: (token) => {
      const n = pxNumber(token);
      return isFontSizeToken(token) ? `${n.toFixed(2)}sp` : `${n.toFixed(2)}dp`;
    },
  },
  "size/pxToCGFloat": {
    type: "value",
    filter: isDimension,
    transform: (token) => `CGFloat(${pxNumber(token).toFixed(2)})`,
  },
};

const customTransformGroups = {
  "prism-android": ["attribute/cti", "name/snake", "color/hex8android", "size/pxToAndroid"],
  "prism-ios-swift": [
    "attribute/cti",
    "name/camel",
    "color/UIColorSwift",
    "content/swift/literal",
    "asset/swift/literal",
    "size/pxToCGFloat",
  ],
};

/**
 * SD merges every source file into one tree, and a root-level
 * $description in each file collides (different text, same path).
 * $description is DTCG metadata, not a token — strip it at parse time
 * so the sources keep their documentation without breaking the build.
 */
function stripDescriptions(node) {
  if (Array.isArray(node)) return node.map(stripDescriptions);
  if (typeof node === "object" && node !== null) {
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === "$description") continue;
      out[key] = stripDescriptions(value);
    }
    return out;
  }
  return node;
}

const parsers = {
  "strip-description": {
    pattern: /\.json$/,
    parser: ({ contents }) => stripDescriptions(JSON.parse(contents)),
  },
};

async function buildTheme(theme) {
  const platforms = {
    css: {
      transformGroup: "css",
      buildPath: "build/style-dictionary/",
      files: [
        {
          destination: `css/${theme.cssFile}`,
          format: "css/variables",
          options: { selector: theme.selector, outputReferences: false },
        },
      ],
    },
  };

  // The extra platforms only need the light (base) token set.
  if (theme.name === "light") {
    platforms.js = {
      transformGroup: "js",
      buildPath: "build/style-dictionary/",
      files: [
        { destination: "ts/tokens.ts", format: "typescript/es6-declarations" },
        { destination: "js/tokens.js", format: "javascript/es6" },
        { destination: "json/tokens.json", format: "json/nested" },
      ],
    };
    platforms.ios = {
      transformGroup: "prism-ios-swift",
      buildPath: "build/style-dictionary/",
      files: [
        {
          destination: "ios/PrismTokens.swift",
          format: "ios-swift/enum.swift",
          filter: (token) => isColor(token) || isDimension(token),
          options: {
            className: "PrismTokens",
            objectType: "enum",
            accessControl: "public",
            import: ["UIKit"],
          },
        },
      ],
    };
    platforms.android = {
      transformGroup: "prism-android",
      buildPath: "build/style-dictionary/",
      files: [
        { destination: "android/colors.xml", format: "android/colors", filter: isColor },
        { destination: "android/dimens.xml", format: "android/dimens", filter: isDimension },
      ],
    };
  }

  const sd = new StyleDictionary({
    source: theme.sources,
    parsers: ["strip-description"],
    hooks: { parsers, transforms: customTransforms, transformGroups: customTransformGroups },
    platforms,
    log: { verbosity: "silent" },
  });
  await sd.buildAllPlatforms();
  console.log(`Style Dictionary: ${theme.name} theme built.`);
}

function mergeCss() {
  const header = [
    "/* Generated by Style Dictionary (scripts/build-tokens-sd.mjs) — do not edit by hand. */",
    "/* Source: tokens/ (DTCG JSON). Run `npm run tokens` to rebuild. */",
    "",
  ].join("\n");
  const parts = THEMES.map((theme) =>
    readFileSync(`build/style-dictionary/css/${theme.cssFile}`, "utf8"),
  );
  mkdirSync("src/app", { recursive: true });
  writeFileSync("src/app/tokens.css", `${header}${parts.join("\n")}`);
  console.log("Merged CSS themes into src/app/tokens.css.");
}

await Promise.all(THEMES.map(buildTheme));
mergeCss();
