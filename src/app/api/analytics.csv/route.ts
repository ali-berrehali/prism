import { getAnalytics } from "@/lib/analytics-data";
import { buildAnalyticsCsv } from "@/lib/analytics";

/**
 * CSV export of exactly the rows the analytics page summarises:
 * one row per semantic token (used/unused) and one per component
 * (usage count). Recomputed from the repo state on every request.
 */
export async function GET() {
  const { adoption, usage } = getAnalytics();
  return new Response(buildAnalyticsCsv(adoption, usage), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="prism-analytics.csv"',
    },
  });
}
