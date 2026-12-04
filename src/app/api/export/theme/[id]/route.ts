import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Marketplace theme export — serves the built-in theme JSON files
 * from tokens/ as downloads. The id is whitelisted; no other path
 * can be read through this route.
 */
const THEMES: Record<string, string> = {
  light: "tokens/semantic/color.json",
  dark: "tokens/semantic/color.dark.json",
  sunset: "tokens/themes/sunset.json",
  ocean: "tokens/themes/ocean.json",
  forest: "tokens/themes/forest.json",
};

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/export/theme/[id]">,
) {
  const { id } = await ctx.params;
  const file = THEMES[id];
  if (!file) {
    return new Response(`Unknown theme: ${id}`, { status: 404 });
  }
  const content = readFileSync(join(/*turbopackIgnore: true*/ process.cwd(), file), "utf8");
  return new Response(content, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${id}.json"`,
    },
  });
}
