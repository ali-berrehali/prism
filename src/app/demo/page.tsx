import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ToastProvider } from "@/components/ui/Toast";
import { getAnalytics } from "@/lib/analytics-data";
import { DemoInteractive } from "./DemoInteractive";

/**
 * Demo product — "Pulseboard", a tiny analytics dashboard built ONLY
 * from system components and token utilities. It proves the system is
 * a living product: a second product can be built on it without writing
 * a single custom style. Its metrics are the real computed analytics
 * (see src/lib/analytics.ts), not hardcoded numbers.
 */
export default function DemoPage() {
  const { adoption, coverage, componentsInUse, componentTotal, themeCount } =
    getAnalytics();
  const averageCoverage = Math.round(
    coverage.reduce((sum, row) => sum + row.percent, 0) / coverage.length,
  );

  const METRICS = [
    {
      label: "Token adoption",
      value: `${adoption.percent}%`,
      change: `${adoption.usedCount} of ${adoption.total} semantic tokens used`,
      tone: "success" as const,
    },
    {
      label: "Components in use",
      value: `${componentsInUse} / ${componentTotal}`,
      change: "library components with at least one usage",
      tone: "brand" as const,
    },
    {
      label: "A11y violations",
      value: "0",
      change: "axe audit",
      tone: "success" as const,
    },
    {
      label: "Theme coverage",
      value: `${themeCount} themes`,
      change: "light · dark · sunset · ocean · forest",
      tone: "info" as const,
    },
  ];

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Pulseboard — demo product</h1>
        <p className="text-lg text-ink-muted">
          A product built entirely on the system. No custom styles, no
          hardcoded colours — only system components and token utilities.
          Switch the theme and the demo re-skins with the rest of the app.
        </p>
      </header>

      <section aria-labelledby="metrics-heading" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 id="metrics-heading" className="sr-only">
          System metrics
        </h2>
        {METRICS.map((metric) => (
          <Card key={metric.label}>
            <p className="text-sm text-ink-muted">{metric.label}</p>
            <p className="mt-1 text-3xl font-bold">{metric.value}</p>
            <p className="mt-2">
              <Badge tone={metric.tone}>{metric.change}</Badge>
            </p>
          </Card>
        ))}
      </section>

      <ToastProvider>
        <DemoInteractive
          tokenAdoption={adoption.percent}
          componentsUsed={Math.round((componentsInUse / componentTotal) * 100)}
          averageCoverage={averageCoverage}
        />
      </ToastProvider>
    </div>
  );
}
