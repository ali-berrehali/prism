import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TOKEN_TOTAL, DARK_OVERRIDES, SUNSET_OVERRIDES } from "@/lib/tokens";

/**
 * Overview — the home of the system. Shows what the system is, the
 * three-tier token architecture, live stats from the token sources,
 * and links into the Token Studio, Component Explorer, and Themes.
 */
export default function Home() {
  return (
    <div className="flex max-w-4xl flex-col gap-10">
      <header className="flex flex-col gap-4">
        <Wordmark name="PRISM" className="text-3xl" />
        <h1 className="text-3xl font-bold leading-tight">
          A design system shipped as a living product
        </h1>
        <p className="max-w-2xl text-lg text-ink-muted">
          Not a static style guide. Tokens, components, and themes that run
          as a real Next.js product — with a Token Studio, a Component
          Explorer, a Theme Builder, and a demo product that consumes the
          system end to end.
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge tone="brand">Next.js 16</Badge>
          <Badge tone="brand">React 19 + TypeScript</Badge>
          <Badge tone="brand">Tailwind CSS v4</Badge>
          <Badge tone="success">WCAG 2.2 AA target</Badge>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/tokens">
            <Button>Explore tokens</Button>
          </Link>
          <Link href="/components">
            <Button variant="secondary">Browse components</Button>
          </Link>
        </div>
      </header>

      <section aria-labelledby="stats-heading" className="grid gap-4 sm:grid-cols-3">
        <h2 id="stats-heading" className="sr-only">
          System statistics
        </h2>
        <Card>
          <p className="text-3xl font-bold">{TOKEN_TOTAL}</p>
          <p className="text-sm text-ink-muted">design tokens in source</p>
        </Card>
        <Card>
          <p className="text-3xl font-bold">3</p>
          <p className="text-sm text-ink-muted">
            themes — light, dark, and Sunset
          </p>
        </Card>
        <Card>
          <p className="text-3xl font-bold">
            {DARK_OVERRIDES.length + SUNSET_OVERRIDES.length}
          </p>
          <p className="text-sm text-ink-muted">
            theme overrides proving re-skinning works
          </p>
        </Card>
      </section>

      <section aria-labelledby="tiers-heading" className="flex flex-col gap-4">
        <h2 id="tiers-heading" className="text-xl font-semibold">
          Three tiers, one direction
        </h2>
        <p className="text-ink-muted">
          Tokens flow one way only: primitive → semantic → component. A
          component never touches a raw value, so a whole theme changes by
          swapping semantic aliases — never by editing components.
        </p>
        <ol className="grid gap-4 sm:grid-cols-3">
          <li>
            <Card>
              <p className="font-semibold">1 · Primitive</p>
              <p className="mt-1 text-sm text-ink-muted">
                Raw values with no meaning — <code>color.violet.500</code>,{" "}
                <code>spacing.4</code>. The palette, nothing else.
              </p>
            </Card>
          </li>
          <li>
            <Card>
              <p className="font-semibold">2 · Semantic</p>
              <p className="mt-1 text-sm text-ink-muted">
                Intent-based aliases — <code>color.interactive.default</code>,{" "}
                <code>color.surface.muted</code>. This is the themable layer.
              </p>
            </Card>
          </li>
          <li>
            <Card>
              <p className="font-semibold">3 · Component</p>
              <p className="mt-1 text-sm text-ink-muted">
                Components read semantic variables only, through Tailwind
                utilities mapped in <code>globals.css</code>.
              </p>
            </Card>
          </li>
        </ol>
      </section>

      <section aria-labelledby="pipeline-heading" className="flex flex-col gap-4">
        <h2 id="pipeline-heading" className="text-xl font-semibold">
          The token pipeline
        </h2>
        <Card>
          <ol className="flex flex-col gap-2 text-sm">
            <li>
              <strong>Source:</strong> DTCG JSON in <code>tokens/</code> —
              primitives, semantic aliases, and per-theme overrides.
            </li>
            <li>
              <strong>Compiler:</strong> Style Dictionary v4{" "}
              (<code>scripts/build-tokens-sd.mjs</code>) reads the DTCG
              sources and emits CSS variables, TypeScript constants,
              iOS Swift, and Android resources into{" "}
              <code>build/style-dictionary/</code>, then merges the three
              theme CSS files into <code>src/app/tokens.css</code> —{" "}
              <code>:root</code> plus one block per theme. The original
              hand-written compiler (<code>scripts/build-tokens.mjs</code>)
              stays as the offline fallback (<code>npm run tokens:legacy</code>).
            </li>
            <li>
              <strong>Runtime:</strong> <code>data-theme</code> on{" "}
              <code>&lt;html&gt;</code> swaps the semantic variables; every
              component re-skins instantly.
            </li>
          </ol>
        </Card>
      </section>

      <section aria-labelledby="market-heading" className="flex flex-col gap-4">
        <h2 id="market-heading" className="text-xl font-semibold">
          Why this product
        </h2>
        <p className="text-ink-muted">
          A fresh uiuxjobsboard.com extraction (3 December 2026, 571 jobs)
          shows design systems in 6 of 9 postings opened — and the
          design-engineer niche (Ping, Chiri) explicitly asks for coded
          systems: tokens, Storybook, and accessible components shipped as
          real code. This project is that niche, built from scratch.
        </p>
      </section>
    </div>
  );
}
