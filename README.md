# Prism

✨ A design system shipped as a **living product** — tokens, components,
themes, and governance that run as a real application, not a static style
guide. Built **from scratch** in Next.js 16 + React 19 + TypeScript +
Tailwind CSS v4, with **109 tokens**, **10 components**, **5 themes**,
**0 accessibility violations**, and the same numbers recomputed
independently in **7 programming languages**. 🔍

> 🎯 **One source of light, refracted into many platforms.** One token
> source compiles to CSS, TypeScript, JavaScript, JSON, iOS Swift, and
> Android XML — and every colour pair it ships passes WCAG 2.2 AA in
> every theme.

---

## 🌈 What it is

- 🪟 **Token Studio** — every design token, live from the DTCG JSON
  source: primitive colours, semantic aliases, spacing, and the type
  scale, with copy-to-clipboard values and **search/filter** across all
  token groups (added in Phase 5).
- 🧩 **Component Explorer** — all 10 components (Button, Badge, Card,
  Input, Select, Table, Modal, Toast, Tabs, Progress) with live demos,
  usage snippets, and an accessibility contract per component —
  rendered from a typed data provider, not hardcoded pages. Full docs in
  [`docs/COMPONENTS.md`](docs/COMPONENTS.md).
- 📖 **Storybook** — autodocs + a11y addon, stories for every component
  (`npm run storybook`, `npm run build-storybook`).
- 🎨 **Theme Builder** — light, dark, and a custom Sunset brand theme,
  plus Ocean and Forest community themes from the marketplace. One
  `data-theme` attribute re-skins the whole product at runtime.
- 🛒 **Theme marketplace** — community themes as JSON files: upload,
  preview, and apply a theme without code changes. Uploads are validated
  — unknown keys, bad colours, and bad references are rejected naming
  the bad key.
- 📊 **Adoption analytics** — token adoption, component usage, and theme
  coverage computed from the real source tree, with a CSV export.
  Live at `/analytics`.
- 🛍️ **Demo products** — "Pulseboard", an analytics dashboard, and
  **Prism Shop checkout** (`/checkout`: cart table, shipping form,
  payment tabs, confirm modal, toast on order, step progress) — both
  built only from system components, proving a second product can ship
  on the system with zero custom styles.
- ♿ **Accessibility checker** — `/accessibility`: contrast ratios
  computed from the resolved token values (34 pairs × 3 themes),
  a live axe report per component run in the browser, focus order read
  from the live DOM, and keyboard-trap / Tabs demos. CI fails on any
  axe violation.
- ⚙️ **Export settings** — real downloads of every Style Dictionary
  output (CSS all themes, TypeScript, JS, JSON, iOS Swift, Android
  colours + dimens) plus built-in theme JSON and the installed
  marketplace theme. Seven export formats, all live at `/settings`.

## ⚙️ How it works

Tokens flow one direction only: **primitive → semantic → component**.

1. 📥 **Source:** DTCG JSON in `tokens/` — primitives, semantic aliases,
   and per-theme overrides.
2. 🔧 **Compiler:** Style Dictionary v4 (`scripts/build-tokens-sd.mjs`,
   DTCG-native) reads the same sources and emits CSS variables,
   TypeScript constants, iOS Swift, and Android resources into
   `build/style-dictionary/`, then merges the three theme CSS files into
   `src/app/tokens.css` — `:root` plus one block per theme. Run it with
   `npm run tokens`. The original hand-written compiler
   (`scripts/build-tokens.mjs`) stays as the offline fallback
   (`npm run tokens:legacy`) and agrees on the count.
3. 🚀 **Runtime:** Tailwind v4 utilities in `globals.css` map to semantic
   token variables. Setting `data-theme` on `<html>` swaps them; every
   component re-skins instantly, with the choice persisted in
   localStorage and applied before first paint.

## 🖋️ Brand

The brand is **text, not an image**. The wordmark renders in Press Start 2P
(loaded locally from `public/fonts/`, never hotlinked), one colour per
letter, with a single `aria-label` so screen readers announce one word.
The README title is plain text — GitHub strips custom fonts from README
text.

## 🧱 Stack

- Next.js 16 (App Router) + React 19 + TypeScript (strict)
- Tailwind CSS v4 (CSS-first `@theme`, no config file)
- Style Dictionary v4 (DTCG-native token pipeline: CSS + TypeScript + iOS + Android)
- Storybook 11 (autodocs + a11y addon) + Vitest + Testing Library + axe-core
- Playwright visual-regression baselines (`npm run visual`) + E2E suite (`tests/e2e.spec.ts`)

## 🚀 Getting started

```bash
npm install
npm run tokens   # rebuild tokens from tokens/ via Style Dictionary
npm run dev      # http://localhost:3000
npm run build    # production build
npm run lint     # ESLint
npm test         # Vitest + Testing Library + axe (with coverage: npm run test:coverage)
npm run storybook      # Storybook on http://localhost:6006
npm run visual         # Playwright visual-regression baselines (needs npm run build first)
npx playwright test tests/e2e.spec.ts   # end-to-end suite (33 tests)
```

## 📏 Measured outcomes

Every number here is computed from the real source tree and token files —
not claimed, measured. Full story in
[`docs/CASE_STUDY.md`](docs/CASE_STUDY.md).

| Measure | Figure |
| --- | --- |
| 🔢 tokens | **109** (47 primitive colours + 35 dimensions + 27 semantic) |
| 🎨 themes | **5** (light, dark, sunset, ocean, forest) |
| 🧩 components | **10**, all in use |
| 📈 token adoption | **85%** (23 of 27 semantic tokens used) |
| 🌍 theme coverage | dark 70%, ocean 52%, forest 52%, sunset 41%, light 0% — average **43%** |
| 🧮 component usage (live) | **184 total** (Button 51, Card 45, Badge 23, Toast 15, Input 14, Progress 9, Table 8, Select 7, Modal 6, Tabs 6) |
| ♿ contrast | **102/102 checks pass WCAG 2.2 AA** (lowest 4.51:1) |
| 🔍 axe violations | **0** on all 10 pages, real browser |
| ✅ Vitest | **76/76 pass**, 96.83% statement coverage |
| 🎭 Playwright E2E | **33/33 pass** (incl. token search/filter, marketplace, checkout, CSV export with exactly 37 data rows) |
| ⌨️ keyboard checks | **2/2 pass** (Modal trap, Tabs keys) |
| 🖼️ visual baselines | **10/10 pass** |

> ⚠️ **Honest Lighthouse note:** performance is **78–81** on the three
> audited pages — below the ≥ 90 target — while accessibility, best
> practices, and SEO are **100 everywhere**. The audit still earned its
> place: it caught axe-core shipping to every page, and the fix cut
> unused JavaScript from 210 KiB to 30 KiB. The remaining cost is
> Next.js/React hydration under Lighthouse's 4x CPU throttling on a
> 1.5-CPU build VM. Full report in
> [`docs/LIGHTHOUSE.md`](docs/LIGHTHOUSE.md) — no ≥ 90 claim is made.

> 📝 **A figure that moved:** component usage was **182** at the end of
> Phase 4. Phase 5 added token search/filter to Token Studio — one more
> `<Input>` and one more `<Badge>` in `src/` — so the live total is now
> **184**. The database seed (`db/`) is the dated Phase 4 snapshot
> (2026-12-04) and still records 182, which is correct for a snapshot;
> the live dashboard and the Rust, Go, and Python tools compute 184
> from the current tree.

## 🌍 Seven languages, one set of numbers

Prism's numbers are not trusted to a single implementation. Seven
languages independently recompute the same facts from the same
repository — and they must agree. Every language's contrast ratios
agree with `data/contrast-table.json` within 0.01 (worst deviation
**0.000048**), and every language's analytics agree on adoption 85%
(23/27) and usage 182 at the time they ran (the Phase 4 tree; the
live tree now reads 184 — see the note above).

| Language | What it does | Size (bytes) | Tests |
| --- | --- | --- | --- |
| 🦀 Rust | `prism-tokens` CLI: token validation, adoption scan, contrast check, combined report (`cli/`) | 155,260 | 114 |
| 🐹 Go | `prism-server`: HTTP JSON API for tokens, themes, contrast, and analytics (`server/`) | 101,458 | 49 |
| 🐍 Python | Token linter, contrast cross-check, analytics seed generator (`scripts/`) | 121,085 | 136 |
| ⚙️ C++ | Contrast-ratio library + `prism-contrast` CLI (`cpp/`) | 74,597 | 236 checks |
| 🗄️ SQL | PostgreSQL schema, seed, and verify checks for the analytics model (`db/`) | 64,312 | 22 verify checks |
| 🔧 C | `prism-guard`: native token/contrast evaluator, WCAG policy gate (`c/`) | 89,509 | 119 assertions |
| ⚡ Zig | `prism-theme`: theme inspector — list, show, diff, contrast (`zig/`) | 85,490 | 31 |

Sizes are source + tests, excluding build artifacts. Every language
beat its target (Rust ≥ 68,500; Go ≥ 47,900; Python ≥ 40,600; C++
≥ 19,500; SQL ≥ 13,900 — each at least 30% bigger than the equivalent
in the earlier Vantage project), with C and Zig added as the hardest
languages in the mix. Each tool has its own README in its folder.

## ♿ Accessibility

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

## 🔁 Governance: how the system grows

A token change follows one loop — **propose → review → versioned
release** — documented in
[`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md). Three guardrails
enforce it automatically: the ESLint rule
`prism/no-hardcoded-values` bans hex/px values in component and page
files; CI fails on any axe violation; and the contrast test suite
asserts all 34 pairs ≥ 4.5:1 in all themes from the built CSS.
`docs/FIGMA_MAPPING.md` maps every component name and prop to its
design element, so design and code cannot silently diverge.

## 📚 Docs

- 📖 [`docs/CASE_STUDY.md`](docs/CASE_STUDY.md) — the end-to-end story,
  with measured outcomes, the polyglot cross-check, and what was learned
- 🗺️ [`docs/PLAN.md`](docs/PLAN.md) — five phases, from tokens and the
  first components through the full library, the accessibility checker,
  the polyglot step, and publishing, with verified figures per phase
- 🚀 [`docs/LIGHTHOUSE.md`](docs/LIGHTHOUSE.md) — the honest performance
  audit (78–81, with the axe-core fix and why 90 was not reached)
- 🧩 [`docs/COMPONENTS.md`](docs/COMPONENTS.md) — the component library
- ♿ [`docs/A11Y.md`](docs/A11Y.md) — the accessibility baseline
- 🤝 [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) — the governance loop
- 🔬 Research notes in [`docs/RESEARCH.md`](docs/RESEARCH.md), system
  rules in [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)

## 💡 Why this product

A fresh uiuxjobsboard.com extraction (3 December 2026, 571 jobs) shows
design systems in 6 of 9 postings opened — and the design-engineer niche
(Ping, Chiri) explicitly asks for coded systems: tokens, Storybook, and
accessible components shipped as real code. This project is that niche,
built from scratch.

## 👤 Author

Ali Berrehail — MIT licence. Clean-room rebuild: architecture studied
from public write-ups, all code written from scratch, no copied code,
no third-party copyright lines, no GPL code.
