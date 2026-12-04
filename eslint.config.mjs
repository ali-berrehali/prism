import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { prismPlugin } from "./eslint-rules/no-hardcoded-values.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Tokens only: ban hardcoded hex colours and px values in
    // component and page files. Stories are examples and may show a
    // literal deliberately, so they are out of scope (see
    // eslint-rules/no-hardcoded-values.mjs for the documented scope).
    files: ["src/components/**/*.tsx", "src/app/**/*.tsx"],
    ignores: ["**/*.stories.tsx"],
    plugins: { prism: prismPlugin },
    rules: { "prism/no-hardcoded-values": "error" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated outputs:
    "storybook-static/**",
    "coverage/**",
  ]),
]);

export default eslintConfig;
