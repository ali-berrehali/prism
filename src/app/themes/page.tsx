import { ThemeCards } from "./ThemeCards";
import { Card } from "@/components/ui/Card";
import { DARK_OVERRIDES, SUNSET_OVERRIDES } from "@/lib/tokens";

/**
 * Theme Builder — how theming works in this system. Themes are data,
 * not code: semantic token overrides in tokens/. Light is the base;
 * dark overrides {DARK_OVERRIDES.length} tokens and Sunset overrides{" "}
 * {SUNSET_OVERRIDES.length}. Components never change.
 */
export default function ThemesPage() {
  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Theme Builder</h1>
        <p className="text-lg text-ink-muted">
          One attribute — <code>data-theme</code> on <code>&lt;html&gt;</code>{" "}
          — swaps the semantic token layer and re-skins the entire product.
          Try it: apply a theme and watch this page change.
        </p>
      </header>

      <ThemeCards />

      <section aria-labelledby="how-heading" className="flex flex-col gap-4">
        <h2 id="how-heading" className="text-xl font-semibold">
          How a theme is built
        </h2>
        <Card>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
            <li>
              Start from the light semantic tokens in{" "}
              <code>tokens/semantic/color.json</code>.
            </li>
            <li>
              Override only what changes — dark overrides{" "}
              <strong>{DARK_OVERRIDES.length} tokens</strong>, Sunset{" "}
              <strong>{SUNSET_OVERRIDES.length}</strong>. Everything else
              inherits.
            </li>
            <li>
              Run <code>npm run tokens</code>. The compiler emits one CSS
              block per theme: <code>:root</code>,{" "}
              <code>[data-theme=&quot;dark&quot;]</code>,{" "}
              <code>[data-theme=&quot;sunset&quot;]</code>.
            </li>
            <li>
              The ThemeToggle (or any code) sets{" "}
              <code>data-theme</code>; the browser swaps the variables at
              runtime. No reload, no component edits.
            </li>
          </ol>
        </Card>
      </section>

      <section aria-labelledby="rules-heading" className="flex flex-col gap-4">
        <h2 id="rules-heading" className="text-xl font-semibold">
          Theming rules
        </h2>
        <Card>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm text-ink-muted">
            <li>Never use pure white or pure black — use off-white and dark gray surfaces.</li>
            <li>Interactive colours must keep 4.5:1 contrast with their &quot;on&quot; text in every theme.</li>
            <li>A new brand theme is a new JSON file, never a code change.</li>
            <li>The theme choice persists in localStorage and applies before first paint (no flash).</li>
          </ul>
        </Card>
      </section>
    </div>
  );
}
