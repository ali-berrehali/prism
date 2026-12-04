import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Table } from "@/components/ui/Table";
import { getAnalytics } from "@/lib/analytics-data";

/**
 * Adoption analytics — every number on this page is computed from
 * the real token data and the real source tree (see src/lib/
 * analytics.ts), never hardcoded. Token adoption scans src/ for
 * each semantic token's CSS variable or Tailwind utility; component
 * usage counts JSX usages; theme coverage is the share of semantic
 * tokens each theme overrides.
 */
export default function AnalyticsPage() {
  const { adoption, usage, coverage, componentsInUse, componentTotal, themeCount } =
    getAnalytics();
  const averageCoverage = Math.round(
    coverage.reduce((sum, row) => sum + row.percent, 0) / coverage.length,
  );

  const metrics = [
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
      label: "Themes",
      value: String(themeCount),
      change: "light, dark, sunset, ocean, forest",
      tone: "info" as const,
    },
    {
      label: "Average theme coverage",
      value: `${averageCoverage}%`,
      change: "mean share of semantic tokens overridden",
      tone: "brand" as const,
    },
  ];

  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Adoption analytics</h1>
        <p className="text-lg text-ink-muted">
          Real usage, computed from the repository itself: which semantic
          tokens the product actually uses, how often each component is
          rendered, and how much of the token layer each theme overrides.
        </p>
        <p>
          <a
            href="/api/analytics.csv"
            download="prism-analytics.csv"
            className="inline-flex h-10 items-center rounded-md bg-brand px-4 font-medium text-brand-on hover:bg-brand-hover"
          >
            Download CSV
          </a>
        </p>
      </header>

      <section aria-labelledby="metrics-heading" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 id="metrics-heading" className="sr-only">
          Adoption metrics
        </h2>
        {metrics.map((metric) => (
          <Card key={metric.label}>
            <p className="text-sm text-ink-muted">{metric.label}</p>
            <p className="mt-1 text-3xl font-bold">{metric.value}</p>
            <p className="mt-2">
              <Badge tone={metric.tone}>{metric.change}</Badge>
            </p>
          </Card>
        ))}
      </section>

      <section aria-labelledby="tokens-heading" className="flex flex-col gap-4">
        <h2 id="tokens-heading" className="text-xl font-semibold">
          Token adoption
        </h2>
        <p className="text-sm text-ink-muted">
          A token counts as used when a source file references its CSS
          variable or one of its Tailwind utilities. The @theme mapping
          block in globals.css is excluded — it lists every token by
          construction. Unused tokens are candidates for removal — or
          for a component that should use them instead of a one-off value.
        </p>
        <Table
          caption="Semantic token adoption"
          columns={[
            { key: "token", header: "Token", sortable: true },
            { key: "status", header: "Status", sortable: true },
          ]}
          rows={adoption.rows.map((row) => ({
            token: row.path,
            status: row.used ? "Used" : "Unused",
          }))}
          rowKey="token"
        />
      </section>

      <section aria-labelledby="components-heading" className="flex flex-col gap-4">
        <h2 id="components-heading" className="text-xl font-semibold">
          Component usage
        </h2>
        <p className="text-sm text-ink-muted">
          JSX usages counted across the demo products and pages. Toast
          is counted via its provider and the useToast hook, since it
          has no JSX tag of its own.
        </p>
        <Table
          caption="Component usage counts"
          columns={[
            { key: "component", header: "Component", sortable: true },
            { key: "usages", header: "Usages", sortable: true },
          ]}
          rows={usage.map((row) => ({ component: row.name, usages: row.count }))}
          rowKey="component"
        />
      </section>

      <section aria-labelledby="themes-heading" className="flex flex-col gap-4">
        <h2 id="themes-heading" className="text-xl font-semibold">
          Theme coverage
        </h2>
        <p className="text-sm text-ink-muted">
          Share of the {adoption.total} semantic tokens each theme
          overrides. Light is the base (0 overrides); everything else
          inherits what it does not list.
        </p>
        <Table
          caption="Theme coverage"
          columns={[
            { key: "theme", header: "Theme", sortable: true },
            { key: "overrides", header: "Overrides", sortable: true },
            { key: "coverage", header: "Coverage", sortable: true },
          ]}
          rows={coverage.map((row) => ({
            theme: row.name,
            overrides: row.overrides,
            coverage: `${row.percent}%`,
          }))}
          rowKey="theme"
        />
      </section>
    </div>
  );
}
