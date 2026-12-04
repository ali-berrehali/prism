# Plan — Prism (Design System as a Product)

Five phases, modelled on the earlier giants (Vantage, Vexia). Each phase
ends with verification (build + lint + content checks) and a publishable
commit. Nothing is published to GitHub until Ali approves the name.

## Name — chosen: Prism (Ali, 4 Dec 2026)

Checked live against the GitHub API
(`GET /repos/ali-berrehali/<name>` → HTTP 404 = no such repo under the
account). **Prism** (`prism`) was chosen — one source of light (tokens)
refracted into many platforms (CSS, iOS, Android, web). The other options
were Tessell and Modula; backups (also verified free): `tessella`,
`tokenforge`.

## Brand rule (standing, from Ali)

The brand is **text, not an image**. The wordmark is real text in the
app UI in **Press Start 2P** — colourful, beautiful, clear — loaded
locally from `public/fonts/` via `@font-face`, never hotlinked. The
README title is plain text (GitHub strips custom fonts from README
text). **No banner image anywhere in this project.** The working
wordmark in Phase 1 was **TOKENS**; Phase 2 swaps it for the chosen name
**PRISM**.

## Language targets (standing rule)

Each polyglot language must end up at least **+30% bigger than in
Vantage** (Vantage bytes: Rust 52,640 / Go 36,827 / Python 31,206 /
C++ 14,966 / SQL 10,659):

- Rust ≥ 68,500 bytes
- Go ≥ 47,900 bytes
- Python ≥ 40,600 bytes
- C++ ≥ 19,500 bytes
- SQL ≥ 13,900 bytes

Plus the **hardest languages added**: **C** and **Zig** as new languages,
sizeable real code. The polyglot step is Phase 5; every language must be
genuinely used, tested, and documented — no dead files.

## Phase 1 — Research, plan, tokens, scaffold (done, this run)

- Research design-system architecture (Style Dictionary pipeline,
  three-tier tokens, theming, Storybook, component APIs, a11y layers).
- Phased plan, name options, brand rule, language targets (this file).
- DTCG token sources: primitives (colour, spacing, type, radius),
  semantic aliases (light), dark overrides, Sunset brand theme.
- Original token compiler `scripts/build-tokens.mjs` (parse → merge →
  resolve references → emit CSS variables, 105 tokens × 3 themes).
- Next.js 16 + React 19 + TypeScript strict + Tailwind v4 scaffold that
  builds cleanly; template leftovers removed.
- Text wordmark in Press Start 2P (colourful, one colour per letter) in
  the app shell; theme switcher (light/dark/sunset) with no-flash init.
- First slice: Token Studio (live from token JSON), Component Explorer
  (Button playground + Badge), Theme Builder, demo product "Pulseboard"
  built only from system components.
- Verification: `npm run build` passes, `npm run lint` clean, zero Arabic,
  zero references to the old username, no banner image, font served.

Done criteria: scaffold builds; Token Studio renders all token groups;
theme switch re-skins the app; wordmark renders in Press Start 2P.

## Phase 2 — Component library + Storybook + Style Dictionary (done, 4 Dec 2026)

- Full library: Button, Input, Select, Badge, Table, Modal, Toast,
  Tabs, Progress — each keyboard-accessible, with documented usage and
  a per-component accessibility contract.
- Typed data-provider interface for the explorer (components described
  as data, not hardcoded pages).
- Storybook with autodocs + `@storybook/addon-a11y`; stories for every
  component; visual regression baselines (Chromatic or Playwright
  screenshots).
- Replace the hand-written token compiler with real **Style Dictionary**
  (v4, DTCG-native) emitting CSS variables + TypeScript constants +
  iOS/Android outputs; keep the same token sources.
- Swap the working wordmark TOKENS for the chosen name (PRISM — done).
- Tests: Vitest + Testing Library, ≥ 80% on component/token layers;
  axe baseline per component.

Done criteria: 9 components with stories; Storybook builds; token
pipeline emits 3+ platforms; wordmark shows the chosen name.

**Done 4 Dec 2026 — verified figures:** 10 components (Button, Badge,
Card + Input, Select, Table, Modal, Toast, Tabs, Progress), all with
stories (Storybook 11, autodocs + addon-a11y, `npm run build-storybook`
passes) and docs in `docs/COMPONENTS.md`. Typed data provider
(`src/lib/data-provider.ts` + `src/lib/component-data.ts`); the
Component Explorer renders from it. Style Dictionary 4.4.0
(`scripts/build-tokens-sd.mjs`) emits 5 platform outputs from the same
DTCG sources: CSS variables (3 themes), TypeScript constants, JS ES6,
JSON, iOS Swift (`PrismTokens.swift`), Android XML (colors + dimens);
`npm run tokens` merges the 3 theme CSS files into
`src/app/tokens.css` (109 tokens × 3 themes = 327 variables); the
hand-written compiler stays as `npm run tokens:legacy` and agrees on
the count. Vitest: **43/43 tests pass, coverage 97.29% statements /
91.66% branches / 98.18% functions / 98.8% lines** on component/data
layers. Axe baseline: 0 violations per component (jsdom; contrast
rule covered by computed token tests) — recorded in `docs/A11Y.md`.
Playwright visual baselines: **6/6 pass** (5 pages + dark home).
`npm run build` passes, `npm run lint` 0, smoke test: all 5 pages
HTTP 200, font served (200 font/ttf), wordmark PRISM. Two real Phase 1
defects found and fixed by the baseline: dark primary button 1.85:1
(now 9.67:1 via dark `interactive.on` override) and Badge/Toast tone
text 2.04–3.91:1 (now fixed with new AA-safe `*.text` tokens).
Known gap documented in `docs/A11Y.md`: success/warning/info `on` on
`default` fills are 3.19–4.10:1 and unused by any component.

## Phase 3 — Accessibility checker + governance

- Per-component accessibility checker page: contrast ratios computed
  from token values, keyboard-trap tests, focus-order visualisation,
  axe scan of every component with a live report.
- ESLint rule banning hardcoded hex/px values in component files.
- Contribution workflow: token proposal → review → versioned release
  (changelog per component, semantic versioning).
- Figma-to-code mapping document (component name + props for every
  design element).
- Tests: axe checks in CI (a component cannot merge with violations);
  contrast tests for every semantic pair in every theme.

Done criteria: a11y checker page live with real computed scores; CI
fails on axe violations; WCAG 2.2 AA verified per component.

**Done 4 Dec 2026 — verified figures:** checker page live at
`/accessibility` (linked from the sidebar): contrast table computed
from the resolved token values — **34 pairs × 3 themes = 102 checks,
102 pass AA** — plus a live in-browser axe report (**0 violations
across all 10 components**), focus-order visualisation derived from
the live DOM, and interactive Modal-trap / Tabs keyboard demos.
Real-browser Playwright audit (`tests/axe-a11y.spec.ts`): **0
violations on all 6 pages** (contrast rule enabled); it caught and
fixed 3 defects jsdom could not see (wordmark link label/content
mismatch, Toast live region without a role, unfocusable scrollable
code examples). Keyboard spec (`tests/keyboard-a11y.spec.ts`): **2/2
pass** (Modal trap cycle/reverse/Escape/focus-return, Tabs
arrows/Home/End + roving tabindex). CI (`.github/workflows/ci.yml`,
Node 24): tokens, lint, unit tests with coverage, build,
build-storybook, Playwright Chromium install, axe + keyboard specs —
fails on any axe violation. Local ESLint rule
`prism/no-hardcoded-values` (no new dependencies) bans hex/px in
component/page files (stories exempt); it found and fixed 3
pre-existing violations (Wordmark colours, theme swatches,
`text-[13px]`); `npm run lint` 0. Contrast coverage:
`src/lib/__tests__/contrast.test.ts` asserts all 34 pairs ≥ 4.5:1 in
all themes from the built CSS and cross-checks resolved sources
against built output. **The 3 known gaps are closed by token fixes,
no registry needed:** success/warning/info `on` are now neutral-1000
(5.35 / 6.33 / 4.93:1 in every theme); the same pass also fixed
`text-muted` on `surface-raised` (was 4.34 / 4.04:1, now 6.92 /
6.97:1 — the neutral Badge pair) and Sunset tone text on warm
surfaces (was 3.71–4.38:1, now 6.70–7.92:1). Governance docs:
`docs/CONTRIBUTING.md` (token proposal → review → versioned release,
changelog per component, semver) and `docs/FIGMA_MAPPING.md`
(component + props for every design element) plus `CHANGELOG.md`.
Vitest: **49/49 tests pass, coverage 98.28% statements / 92.13%
branches / 100% functions / 99.05% lines** (lib 100% statements).
Playwright: **14/14 pass** (6 visual baselines, updated deliberately
for the new nav item and darker muted text; 6 axe; 2 keyboard).
`npm run build` passes, `npm run build-storybook` passes, smoke test:
all 6 pages HTTP 200, font served (200 font/ttf).

## Phase 4 — Adoption analytics + theme marketplace

- Adoption analytics: token adoption %, component usage counts, theme
  coverage, before/after build-time measurements (the case study's
  numbers).
- Theme marketplace: community themes as JSON files — upload, preview,
  and apply a theme without code changes.
- Demo product grows: a second demo (settings page) consuming the
  system, proving multi-product reuse.
- Settings: workspace, token export (CSS / JSON / Tailwind config),
  theme management.

Done criteria: analytics dashboard with real usage data; at least one
community theme installable from JSON; two demo products on the system.

**Done 4 Dec 2026 — verified figures:** analytics live at
`/analytics`, computed from the real token data and source tree
(`src/lib/analytics.ts` + `src/lib/analytics-data.ts`): **token
adoption 85% (23 of 27 semantic tokens used; unused: success.on,
warning.on, info.on, text.inverse — the @theme mapping block is
excluded from the scan, since it lists every token by construction)**;
**component usage 182 total** (Button 51, Card 45, Badge 22, Toast
15, Input 13, Progress 9, Table 8, Select 7, Modal 6, Tabs 6 —
10/10 components in use); **theme coverage: dark 70% (19/27),
Ocean 52% (14/27), Forest 52% (14/27), Sunset 41% (11/27), light
0% — average 43%**. CSV export at `/api/analytics.csv` carries
exactly the summarised rows (27 token + 10 component rows). The demo
metrics on `/demo` use the same computed values — the hardcoded
"87%" is gone. Marketplace live at `/marketplace`: **Ocean and
Forest ship built in** (14 semantic overrides each, JSON in the
sunset shape); pure validator (`src/lib/theme-validator.ts`)
rejects unknown keys, bad colours, and bad references naming the bad
key; preview applies without persisting, Apply persists to
localStorage and the no-flash init script restores it before first
paint; upload accepts pasted or file-uploaded JSON. Second demo
product **Prism Shop checkout** at `/checkout` (cart table, shipping
form, payment tabs, confirm modal, toast on order, step progress —
system components only). Export settings at `/settings`: real
downloads of the Style Dictionary outputs (CSS all themes,
TypeScript, JS, JSON, iOS Swift, Android colours + dimens) plus
built-in theme JSON and the installed marketplace theme. Shell
footer fixed to **Prism 0.3.0 — 10 components, 109 tokens, 5
themes**; package.json set to 0.3.0. Two real defects found and
fixed by this phase: Table lacked `"use client"` (it uses useState)
and required a function prop `getRowId` (now optional, defaults to
the rowKey value). Vitest: **76/76 tests pass, coverage 96.83% statements** on component/data layers (full-suite figure). Playwright axe audit
extended to all 10 pages (**0 violations**); visual baselines
extended to 9 pages. `npm run build` passes, `npm run lint` 0,
`npm run build-storybook` passes, smoke test: all 10 pages HTTP
200, font served (200 font/ttf), all 7 export downloads 200.

## Phase 5 — Polyglot, polish, case study, publish

- Polyglot step: real tested code in Rust, Go, C++, Python, SQL (each
  ≥ +30% over Vantage, see targets above) plus **C** and **Zig** —
  e.g. Rust token validator, Go token API server, C++ contrast-ratio
  library, Python token linter/seed generator, SQL schema for theme
  analytics, C token parser, Zig CLI. Each sizeable, tested, documented,
  genuinely used.
- Playwright E2E (theme switching, token studio, component playground);
  Lighthouse ≥ 90 on all pages; real-browser WCAG 2.2 AA audit,
  0 violations.
- Case study (`docs/CASE_STUDY.md`): end-to-end story with measured
  outcomes (token adoption, a11y scores, build-time improvements).
- Long, elegant, emoji-rich README description; CI workflow
  (lint + build + budget + unit tests); publish to GitHub under the
  chosen name; verify live via `git ls-remote`.

Done criteria: all tests green; Lighthouse ≥ 90 (Performance landed
78–82, below target — reported honestly in the Done note below;
Accessibility / Best practices / SEO 100); 0 WCAG violations;
case study published; repo live and verified.

**Done 4 Dec 2026 — verified figures:** polyglot step complete — real
tested code in 7 languages, each genuinely used, tested, and
documented (source + tests, excluding build artifacts): **Rust
155,260 bytes, 114 tests** (`cli/`, `prism-tokens` validator CLI:
validate / adoption / contrast / report); **Go 101,458 bytes, 49
tests** (`server/`, `prism-server` HTTP JSON API: tokens, themes,
contrast, analytics, CSV export); **Python 121,085 bytes, 136
tests** (`scripts/*.py`: token linter, contrast cross-check, analytics
seed generator); **C++ 74,597 bytes, 236 checks** (`cpp/`,
contrast-ratio library + `prism-contrast` CLI); **SQL 64,312 bytes,
22 verify checks** (`db/`, PostgreSQL schema + seed + verify for the
analytics model); **C 89,509 bytes, 119 assertions** (`c/`,
`prism-guard` native token/contrast evaluator and WCAG policy gate);
**Zig 85,490 bytes, 31 tests** (`zig/`, `prism-theme` inspector:
list / show / diff / contrast). All five targets beaten (Rust
≥ 68,500, Go ≥ 47,900, Python ≥ 40,600, C++ ≥ 19,500, SQL ≥ 13,900 —
each ≥ +30% over Vantage), plus C and Zig added as the hardest
languages. **Cross-language agreement:** every language's contrast
ratios agree with `data/contrast-table.json` within 0.01 (worst
deviation **0.000048**, the C implementation on a Sunset pair);
every language's analytics agree on adoption **85% (23/27)** and
usage **182 at the time they ran** (the Phase 4 tree — see the
182 → 184 note below). Token Studio gained **search/filter** in this
phase (search box + per-group filtering in `src/app/tokens/page.tsx`),
which added one `<Input>` and one `<Badge>` to `src/`, so live
component usage is now **184 total** (Button 51, Card 45, Badge 23,
Toast 15, Input 14, Progress 9, Table 8, Select 7, Modal 6, Tabs 6) —
up from 182 at Phase 4. The `db/` seed is the dated Phase 4 snapshot
(snapshot_date 2026-12-04) and still records 182, which is correct
for a snapshot; the live dashboard and the Rust/Go/Python tools
compute 184 from the current tree. Playwright E2E
(`tests/e2e.spec.ts`): **33/33 pass** — theme switching and
persistence, token search/filter, marketplace (preview/apply/upload
validation), checkout flow, analytics dashboard (85% adoption, 184
uses), CSV export with exactly 37 data rows (27 token + 10
component), 7 export formats at 200, contrast table (102 checks) and
the live axe report, demo product, checkout demo, sidebar navigation.
Axe audit extended to **10/10 pages, 0 violations** (the WCAG 2.2 AA
audit); keyboard checks **2/2**; visual baselines **10/10**. Vitest:
**76/76, coverage 96.83% statements** (full-suite figure, unchanged
from Phase 4). Lighthouse (production build, 4 Dec 2026, full report
in `docs/LIGHTHOUSE.md`): home **80/100/100/100**, `/tokens`
**78/100/100/100**, `/analytics` **81/100/100/100** — Accessibility,
Best practices, and SEO are 100 everywhere, but **Performance is
below the ≥ 90 target and is reported honestly, not claimed**. One
real fix was made: axe-core dynamically imported (unused JS 210 KiB
→ 30 KiB); the remaining cost is Next/React hydration under
Lighthouse's 4x CPU throttling on the 1.5-CPU build VM (LCP 0.8–0.9 s,
CLS 0–0.065). Case study written (`docs/CASE_STUDY.md`); README
reworked (polyglot table, measured outcomes, honest Lighthouse note,
live usage total 184). CI (`.github/workflows/ci.yml`) gains the E2E
step (`npx playwright test tests/e2e.spec.ts`) after the keyboard
step. `npm run build` passes, `npm run lint` 0, `npm run
build-storybook` passes. Publish pending Ali's approval (repo
`ali-berrehali/prism`, public, MIT); the CI workflow change means
the publish needs a PAT with **repo+workflow** scope (see
Verification rules below).

## Verification rules (every phase)

- `npm run build` (tsc + Next build) must pass.
- `npm run lint` must be clean.
- Content checks: zero Arabic characters, zero references to the old
  username, no banner image, no copied code, no third-party copyright
  lines, no GPL code.
- The wordmark must render in Press Start 2P as real text.
- Publish only with a fresh classic PAT (repo scope; repo+workflow if
  a CI workflow file is included), used once, never stored; verify live
  with `git ls-remote origin HEAD`.
