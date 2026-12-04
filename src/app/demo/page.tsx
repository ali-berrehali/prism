import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ToastProvider } from "@/components/ui/Toast";
import { DemoInteractive } from "./DemoInteractive";

/**
 * Demo product — "Pulseboard", a tiny analytics dashboard built ONLY
 * from system components and token utilities. It proves the system is
 * a living product: a second product can be built on it without writing
 * a single custom style.
 */

const METRICS = [
  { label: "Token adoption", value: "87%", change: "+6 pts", tone: "success" },
  { label: "Components shipped", value: "10 / 10", change: "Phase 2", tone: "brand" },
  { label: "A11y violations", value: "0", change: "axe baseline", tone: "success" },
  { label: "Theme coverage", value: "3 themes", change: "light · dark · sunset", tone: "info" },
] as const;

export default function DemoPage() {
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
        <DemoInteractive />
      </ToastProvider>
    </div>
  );
}
