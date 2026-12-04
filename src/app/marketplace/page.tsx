import { MarketplaceClient } from "./MarketplaceClient";
import { resolveThemeVariables } from "@/lib/marketplace";
import {
  FOREST_OVERRIDES,
  OCEAN_OVERRIDES,
  PRIMITIVE_COLORS,
  SEMANTIC_COLORS,
} from "@/lib/tokens";

/**
 * Theme marketplace — community themes as JSON files, in the same
 * shape as tokens/themes/sunset.json. Ocean and Forest ship built
 * in; any pasted or uploaded theme JSON is validated against the
 * token schema before it can be previewed or applied. A theme is
 * only persisted when the user clicks Apply — preview never writes
 * to storage.
 */
export default function MarketplacePage() {
  const themes = [
    {
      id: "ocean",
      name: "Ocean",
      author: "Prism community",
      description:
        "Cool blue surfaces with a deep sky interactive colour. Built on the light theme.",
      overrides: OCEAN_OVERRIDES,
      variables: resolveThemeVariables(
        OCEAN_OVERRIDES,
        PRIMITIVE_COLORS,
        SEMANTIC_COLORS,
      ),
    },
    {
      id: "forest",
      name: "Forest",
      author: "Prism community",
      description:
        "Green surfaces with a deep emerald interactive colour. Built on the light theme.",
      overrides: FOREST_OVERRIDES,
      variables: resolveThemeVariables(
        FOREST_OVERRIDES,
        PRIMITIVE_COLORS,
        SEMANTIC_COLORS,
      ),
    },
  ];

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Theme marketplace</h1>
        <p className="text-lg text-ink-muted">
          Community themes are just JSON files — semantic token
          overrides, no code. Preview one to try it, Apply to keep it
          after reload. Upload your own and it is validated before it
          can touch the page.
        </p>
      </header>
      <MarketplaceClient
        themes={themes}
        semanticPaths={SEMANTIC_COLORS.map((token) => token.path)}
        referencePaths={[...PRIMITIVE_COLORS, ...SEMANTIC_COLORS].map(
          (token) => token.path,
        )}
        primitives={PRIMITIVE_COLORS}
        semantic={SEMANTIC_COLORS}
      />
    </div>
  );
}
