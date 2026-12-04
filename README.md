# Prism

A design system shipped as a **living product**, built **from scratch** in
Next.js + React + TypeScript + Tailwind CSS. Tokens, components, and themes
that run as a real product — not a static style guide.

## What it is

- **Token Studio** — every design token, live from the DTCG JSON source:
  primitive colours, semantic aliases, spacing, and the type scale, with
  copy-to-clipboard values.
- **Component Explorer** — all 10 components (Button, Badge, Card,
  Input, Select, Table, Modal, Toast, Tabs, Progress) with live demos,
  usage snippets, and an accessibility contract per component — rendered
  from a typed data provider, not hardcoded pages. Full docs in
  [`docs/COMPONENTS.md`](docs/COMPONENTS.md).
- **Storybook** — autodocs + a11y addon, stories for every component
  (`npm run storybook`, `npm run build-storybook`).
- **Theme Builder** — light, dark, and a custom Sunset brand theme. One
  `data-theme` attribute re-skins the whole product at runtime.
- **Demo product** — "Pulseboard", a small analytics dashboard built only
  from system components, proving a second product can ship on the system
  with zero custom styles.
- **Accessibility checker** — `/accessibility`: contrast ratios computed
  from the resolved token values (34 pairs × 3 themes), a live axe
  report per component run in the browser, focus order read from the
  live DOM, and keyboard-trap / Tabs demos. CI fails on any axe
  violation.

## How it works

Tokens flow one direction only: **primitive → semantic → component**.

1. **Source:** DTCG JSON in `tokens/` — primitives, semantic aliases, and
   per-theme overrides.
2. **Compiler:** Style Dictionary v4 (`scripts/build-tokens-sd.mjs`,
   DTCG-native) reads the same sources and emits CSS variables,
   TypeScript constants, iOS Swift, and Android resources into
   `build/style-dictionary/`, then merges the three theme CSS files into
   `src/app/tokens.css` — `:root` plus one block per theme. Run it with
   `npm run tokens`. The original hand-written compiler
   (`scripts/build-tokens.mjs`) stays as the offline fallback
   (`npm run tokens:legacy`).
3. **Runtime:** Tailwind v4 utilities in `globals.css` map to semantic
   token variables. Setting `data-theme` on `<html>` swaps them; every
   component re-skins instantly, with the choice persisted in
   localStorage and applied before first paint.

## Brand

The brand is **text, not an image**. The wordmark renders in Press Start 2P
(loaded locally from `public/fonts/`, never hotlinked), one colour per
letter, with a single `aria-label` so screen readers announce one word.
The README title is plain text — GitHub strips custom fonts from README
text.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript (strict)
- Tailwind CSS v4 (CSS-first `@theme`, no config file)
- Style Dictionary v4 (DTCG-native token pipeline: CSS + TypeScript + iOS + Android)
- Storybook 11 (autodocs + a11y addon) + Vitest + Testing Library + axe-core
- Playwright visual-regression baselines (`npm run visual`)

## Getting started

```bash
npm install
npm run tokens   # rebuild tokens from tokens/ via Style Dictionary
npm run dev      # http://localhost:3000
npm run build    # production build
npm run lint     # ESLint
npm test         # Vitest + Testing Library + axe (with coverage: npm run test:coverage)
npm run storybook      # Storybook on http://localhost:6006
npm run visual         # Playwright visual-regression baselines (needs npm run build first)
```

## Accessibility

WCAG 2.2 AA target. Baseline in [`docs/A11Y.md`](docs/A11Y.md):
axe 0 violations per component (jsdom) and 0 violations on all 10 pages
in the real-browser Playwright audit, every covered colour pair
(34 pairs × 3 themes = 102 checks) ≥ 4.5:1 in all three themes
(computed from the real token values, enforced by test). Live checker
at `/accessibility`: computed contrast table, per-component axe report
run in the browser, focus-order visualisation, keyboard demos. Phase 2
fixed two real Phase 1 defects the baseline caught: the dark primary
button (white on violet-300, 1.85:1) and Badge/Toast tone text
(2.04–3.91:1). Phase 3 fixed the three known `on`-token gaps by
changing them to neutral-1000 (was 3.19–4.10:1, now 4.93–6.33:1) and
three more sub-AA pairs the full coverage found. Governance in
[`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) and
[`docs/FIGMA_MAPPING.md`](docs/FIGMA_MAPPING.md); changelog in
[`CHANGELOG.md`](CHANGELOG.md).

## Phased plan

See [`docs/PLAN.md`](docs/PLAN.md) — five phases, from tokens and the
first components (this run) through the full library, Storybook, the
accessibility checker, the polyglot step, and publishing. Research notes
in [`docs/RESEARCH.md`](docs/RESEARCH.md), system rules in
[`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md).

## Why this product

A fresh uiuxjobsboard.com extraction (3 December 2026, 571 jobs) shows
design systems in 6 of 9 postings opened — and the design-engineer niche
(Ping, Chiri) explicitly asks for coded systems: tokens, Storybook, and
accessible components shipped as real code. This project is that niche,
built from scratch.

## Author

Ali Berrehail — MIT licence. Clean-room rebuild: architecture studied
from public write-ups, all code written from scratch, no copied code,
no third-party copyright lines, no GPL code.
