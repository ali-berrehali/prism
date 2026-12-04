import type { Metadata } from "next";
import { AxeReport } from "@/components/a11y/AxeReport";
import { FocusOrderDemo } from "@/components/a11y/FocusOrderDemo";
import { KeyboardDemos } from "@/components/a11y/KeyboardDemos";
import { Badge } from "@/components/ui/Badge";
import {
  AA_RATIO,
  THEMES,
  computeContrastTable,
  resolveThemeColors,
} from "@/lib/contrast";

export const metadata: Metadata = {
  title: "Accessibility checker — Prism",
  description:
    "Contrast ratios computed from the real token values, a live axe report per component, focus order from the live DOM, and keyboard-trap demos.",
};

/**
 * Accessibility checker — every number on this page is computed from
 * real values at render time. The contrast table resolves the DTCG
 * token sources (primitives + semantic aliases + per-theme overrides)
 * and computes WCAG ratios from the resolved hex values; the axe
 * report runs axe-core in the browser below; the focus order is read
 * from the live DOM.
 */
export default function AccessibilityPage() {
  const themes = resolveThemeColors();
  const rows = computeContrastTable(themes);
  const total = rows.length * THEMES.length;
  const passing = rows.reduce(
    (sum, row) => sum + THEMES.filter((theme) => row.ratios[theme] >= AA_RATIO).length,
    0,
  );

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Accessibility checker</h1>
      <p className="mt-2 max-w-2xl text-ink-muted">
        WCAG 2.2 AA target (4.5:1 for normal text). The contrast table is
        computed from the resolved token values — references resolved
        against primitives, dark and Sunset overrides applied — never from
        a hardcoded pass/fail list. The axe report and focus order below
        run against the live page.
      </p>

      <section aria-labelledby="contrast-heading" className="mt-8">
        <h2 id="contrast-heading" className="text-xl font-semibold text-ink">
          Contrast — every semantic pair, every theme
        </h2>
        <p className="mt-2 text-sm text-ink-muted" data-testid="contrast-summary">
          {passing} of {total} checks pass AA ({AA_RATIO}:1).{" "}
          {rows.length} pairs × {THEMES.length} themes. The pair list and
          the intent behind each pairing live in{" "}
          <code className="font-mono">src/lib/contrast.ts</code>.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">
              Contrast ratio for every semantic text-on-fill pair in the light, dark, and Sunset themes
            </caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="px-2 py-2 font-semibold text-ink">Pair</th>
                <th scope="col" className="px-2 py-2 font-semibold text-ink">Intent</th>
                {THEMES.map((theme) => (
                  <th key={theme} scope="col" className="px-2 py-2 text-right font-semibold text-ink">
                    {theme[0].toUpperCase() + theme.slice(1)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.fg}-on-${row.bg}`} className="border-b border-line">
                  <td className="px-2 py-2 font-mono text-ink">
                    {row.fg}
                    <span className="text-ink-muted"> on </span>
                    {row.bg}
                  </td>
                  <td className="px-2 py-2 text-ink-muted">{row.intent}</td>
                  {THEMES.map((theme) => {
                    const ratio = row.ratios[theme];
                    const pass = ratio >= AA_RATIO;
                    return (
                      <td key={theme} className="px-2 py-2 text-right">
                        <span className="mr-2 font-mono text-ink">{ratio.toFixed(2)}:1</span>
                        <Badge tone={pass ? "success" : "danger"}>
                          {pass ? "Pass" : "Fail"}
                        </Badge>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-ink-muted">
          Resolved values behind the table (light theme):{" "}
          {rows.slice(0, 3).map((row) => (
            <span key={row.fg} className="mr-3 font-mono">
              {row.fg} {themes.light[row.fg]} / {row.bg} {themes.light[row.bg]}
            </span>
          ))}
          …full values are in the token sources under{" "}
          <code className="font-mono">tokens/</code>.
        </p>
      </section>

      <AxeReport />
      <FocusOrderDemo />
      <KeyboardDemos />
    </div>
  );
}
