/**
 * Server-side analytics assembly — the single place that wires the
 * real token data to the real source tree. Pages and route handlers
 * call getAnalytics(); the pure computation lives in analytics.ts
 * and stays unit-testable over a fake file map.
 */
import { join } from "node:path";
import {
  DARK_OVERRIDES,
  FOREST_OVERRIDES,
  OCEAN_OVERRIDES,
  SEMANTIC_COLORS,
  SUNSET_OVERRIDES,
} from "./tokens";
import {
  computeComponentUsage,
  computeThemeCoverage,
  computeTokenAdoption,
  loadSourceFiles,
} from "./analytics";
import type {
  ComponentUsageRow,
  ThemeCoverageRow,
  TokenAdoption,
} from "./analytics";

export type AnalyticsReport = {
  adoption: TokenAdoption;
  usage: ComponentUsageRow[];
  coverage: ThemeCoverageRow[];
  componentsInUse: number;
  componentTotal: number;
  themeCount: number;
};

export function getAnalytics(): AnalyticsReport {
  const files = loadSourceFiles(join(process.cwd(), "src"));
  const adoption = computeTokenAdoption(SEMANTIC_COLORS, files);
  const usage = computeComponentUsage(files);
  const coverage = computeThemeCoverage(SEMANTIC_COLORS.length, [
    { id: "light", name: "Light", overrides: 0 },
    { id: "dark", name: "Dark", overrides: DARK_OVERRIDES.length },
    { id: "sunset", name: "Sunset", overrides: SUNSET_OVERRIDES.length },
    { id: "ocean", name: "Ocean", overrides: OCEAN_OVERRIDES.length },
    { id: "forest", name: "Forest", overrides: FOREST_OVERRIDES.length },
  ]);
  return {
    adoption,
    usage,
    coverage,
    componentsInUse: usage.filter((row) => row.count > 0).length,
    componentTotal: usage.length,
    themeCount: coverage.length,
  };
}
