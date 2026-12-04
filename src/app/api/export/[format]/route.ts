import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Token export — serves the real Style Dictionary pipeline outputs
 * (see scripts/build-tokens-sd.mjs), never hand-written copies.
 * CSS is the merged tokens.css (all three themes); the rest come
 * from build/style-dictionary/.
 */

const EXPORTS: Record<string, { file: string; filename: string; type: string }> = {
  css: {
    file: "src/app/tokens.css",
    filename: "prism-tokens.css",
    type: "text/css; charset=utf-8",
  },
  ts: {
    file: "build/style-dictionary/ts/tokens.ts",
    filename: "prism-tokens.ts",
    type: "text/plain; charset=utf-8",
  },
  js: {
    file: "build/style-dictionary/js/tokens.js",
    filename: "prism-tokens.js",
    type: "text/javascript; charset=utf-8",
  },
  json: {
    file: "build/style-dictionary/json/tokens.json",
    filename: "prism-tokens.json",
    type: "application/json; charset=utf-8",
  },
  swift: {
    file: "build/style-dictionary/ios/PrismTokens.swift",
    filename: "PrismTokens.swift",
    type: "text/plain; charset=utf-8",
  },
  "android-colors": {
    file: "build/style-dictionary/android/colors.xml",
    filename: "prism-colors.xml",
    type: "application/xml; charset=utf-8",
  },
  "android-dimens": {
    file: "build/style-dictionary/android/dimens.xml",
    filename: "prism-dimens.xml",
    type: "application/xml; charset=utf-8",
  },
};

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/export/[format]">,
) {
  const { format } = await ctx.params;
  const entry = EXPORTS[format];
  if (!entry) {
    return new Response(`Unknown export format: ${format}`, { status: 404 });
  }
  const content = readFileSync(join(/*turbopackIgnore: true*/ process.cwd(), entry.file), "utf8");
  return new Response(content, {
    headers: {
      "Content-Type": entry.type,
      "Content-Disposition": `attachment; filename="${entry.filename}"`,
    },
  });
}
