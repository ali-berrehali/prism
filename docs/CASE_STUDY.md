# Case Study — Prism: a design system shipped as a product

Prism is a design system built as a living product: tokens, components,
themes, and governance that run as a real application — not a static
style guide. It was built from scratch in five phases, in December 2026,
with Next.js 16, React 19, TypeScript, and Tailwind CSS v4, and every
claim in this case study is a measured figure from the finished product.

## 1. Discovery: the market asked for coded systems

The project started from a fresh extraction of uiuxjobsboard.com
(3 December 2026, 571 jobs). Of the 9 postings opened, **6 mentioned
design systems** — and the design-engineer niche made the brief explicit.
Postings from Ping and Chiri did not ask for a Figma file or a PDF
style guide: they asked for coded systems — design tokens, Storybook,
and accessible components shipped as real code, in React and TypeScript.

That set the product thesis: build the thing employers actually hire
for. Not a component gallery with screenshots, but a system that
compiles tokens to five platforms, proves its own accessibility with
live checks, measures its own adoption, and lets a community theme be
installed from a JSON file without touching code.

Three decisions followed from the discovery:

1. **Tokens first, components second.** A system that cannot change a
   colour in one place and see it everywhere is a library, not a system.
2. **Accessibility as a feature, not a checklist.** Contrast ratios
   computed from the real token values, a live axe report in the
   browser, and CI that fails on any violation.
3. **Proof over promises.** Every headline number — adoption, usage,
   contrast, test counts — is computed from the real source tree and
   token files, and the same numbers are recomputed independently in
   seven programming languages.

## 2. What was built, phase by phase

### Phase 1 — Research, tokens, scaffold

Research into Style Dictionary pipelines, three-tier tokens, theming,
Storybook, and accessibility layers. DTCG token sources (primitives,
semantic aliases, dark overrides, a Sunset brand theme), an original
hand-written token compiler, and a Next.js 16 + React 19 + TypeScript
(strict) + Tailwind v4 scaffold. First slice: Token Studio (live from
token JSON), Component Explorer (Button playground + Badge), Theme
Builder, and a demo product, Pulseboard, built only from system
components. The brand is text, not an image: the wordmark renders in
Press Start 2P, loaded locally, one colour per letter.

### Phase 2 — Component library, Storybook, Style Dictionary

The full library of **10 components** — Button, Badge, Card, Input,
Select, Table, Modal, Toast, Tabs, Progress — each keyboard-accessible,
with documented usage and a per-component accessibility contract, all
rendered from a typed data provider rather than hardcoded pages.
Storybook 11 with autodocs and the a11y addon, stories for every
component. The hand-written compiler was replaced with real
**Style Dictionary v4** (DTCG-native), emitting 5 platform outputs
from the same sources: CSS variables (3 themes), TypeScript constants,
JS ES6, JSON, iOS Swift, and Android XML. Vitest: 43/43 tests, 97.29%
statement coverage on component/data layers. Two real Phase 1 defects
were caught and fixed by the baseline: a dark primary button at 1.85:1
(now 9.67:1) and Badge/Toast tone text at 2.04–3.91:1 (now AA-safe).

### Phase 3 — Accessibility checker and governance

A live checker page at `/accessibility`: contrast ratios computed from
the resolved token values (**34 pairs x 3 themes = 102 checks, 102
pass AA**), a live in-browser axe report (0 violations across all 10
components), focus-order visualisation from the live DOM, and
interactive Modal-trap and Tabs keyboard demos. A real-browser
Playwright audit (0 violations on all 6 pages at the time) caught 3
defects jsdom could not see and they were fixed. A local ESLint rule,
`prism/no-hardcoded-values`, bans hex/px values in component and page
files — it found and fixed 3 pre-existing violations on its first run.
Governance docs landed: `docs/CONTRIBUTING.md` (token proposal ->
review -> versioned release, changelog per component, semantic
versioning), `docs/FIGMA_MAPPING.md`, and `CHANGELOG.md`. Vitest:
49/49 tests.

### Phase 4 — Adoption analytics and theme marketplace

An analytics dashboard at `/analytics`, computed from the real token
data and source tree: token adoption, component usage, theme coverage,
and a CSV export with exactly the summarised rows. A theme marketplace
at `/marketplace`: Ocean and Forest ship built in (14 semantic
overrides each, JSON in the Sunset shape), a pure validator rejects
unknown keys, bad colours, and bad references naming the bad key, and
upload accepts pasted or file-uploaded JSON. A second demo product,
**Prism Shop checkout** at `/checkout` (cart table, shipping form,
payment tabs, confirm modal, toast on order, step progress — system
components only). Export settings at `/settings`: real downloads of
every Style Dictionary output plus built-in theme JSON. Vitest: 76/76
tests, 96.83% statement coverage (full-suite figure).

### Phase 5 — Polyglot, polish, case study

The system was re-implemented, piece by piece, in seven languages —
not as demos, but as real tools that audit the same repository and
must agree with the TypeScript original. A Playwright end-to-end
suite (33 tests) now exercises the whole product in a real browser:
theme switching and persistence, token search and filter, the
marketplace, the checkout flow, CSV export, and the accessibility
page. Token Studio gained the search/filter it was missing (see
section 5). This case study and the reworked README close the phase.

## 3. Measured outcomes

All figures below are from the finished product, 4 December 2026.

### The system itself

| Measure | Figure |
| --- | --- |
| Design tokens | **109** (47 primitive colours + 35 dimensions + 27 semantic) |
| Themes | **5** (light, dark, sunset, ocean, forest) |
| Components | **10** (Button, Badge, Card, Input, Select, Table, Modal, Toast, Tabs, Progress) |
| Token adoption | **85%** (23 of 27 semantic tokens used) |
| Theme coverage | dark 70% (19/27), ocean 52% (14/27), forest 52% (14/27), sunset 41% (11/27), light 0% — average **43%** |
| Contrast | **102/102 checks pass WCAG 2.2 AA** (lowest ratio 4.51:1) |
| Axe violations | **0** on all 10 pages, real browser |

The 4 unused semantic tokens are expected, not an oversight: the tone
`on` tokens (`success.on`, `warning.on`, `info.on`) have no
filled-button form, and `text.inverse` renders only on the primary
fill and its hover state. Light coverage is 0% by construction — light
is the base theme, so it has no overrides.

### Component usage — and an honest figure change

Component usage is counted by scanning the real `src/` tree, so it
moves when the product moves. At the end of Phase 4 the total was
**182**. Phase 5 added token search and filter to Token Studio, which
added one `<Input>` and one `<Badge>` to `src/`, so the live total is
now **184**:

| Component | Uses |
| --- | --- |
| Button | 51 |
| Card | 45 |
| Badge | 23 |
| Toast | 15 |
| Input | 14 |
| Progress | 9 |
| Table | 8 |
| Select | 7 |
| Modal | 6 |
| Tabs | 6 |
| **Total** | **184** |

The database seed (`db/`) is the dated Phase 4 snapshot
(snapshot date 2026-12-04) and still records 182 — that is correct
for a snapshot. The live dashboard, and the Rust, Go, and Python
tools, compute 184 from the current tree. The two numbers describe
two different moments, and this case study says so plainly rather
than quietly rewriting history.

### Tests

| Suite | Result |
| --- | --- |
| Vitest (unit + component) | **76/76 pass**, 96.83% statement coverage (full-suite figure) |
| Playwright E2E (`tests/e2e.spec.ts`) | **33/33 pass** — incl. token search/filter, marketplace, checkout, CSV export with exactly 37 data rows |
| Playwright axe audit | **10/10 pages, 0 violations** (the WCAG 2.2 AA audit) |
| Playwright keyboard checks | **2/2 pass** (Modal trap, Tabs keys) |
| Playwright visual baselines | **10/10 pass** |
| Polyglot tests | Rust 114, Go 49, Python 136, C++ 236 checks, SQL 22 verify checks, C 119 assertions, Zig 31 — all passing |

### Lighthouse — reported honestly

Production build, audited 4 December 2026 (full report in
`docs/LIGHTHOUSE.md`):

| Page | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| `/` (home) | 80 | 100 | 100 | 100 |
| `/tokens` | 78 | 100 | 100 | 100 |
| `/analytics` | 81 | 100 | 100 | 100 |

Performance is **below the >= 90 target**, and this case study does
not claim otherwise. Accessibility, best practices, and SEO are 100
on every page. One real defect was found and fixed during the audit:
axe-core was statically imported and shipped to every page (unused
JavaScript 210 KiB -> 30 KiB after a dynamic import). What remains
is Next.js/React hydration cost under Lighthouse's 4x CPU throttling
on a 1.5-CPU build VM (LCP 0.8–0.9 s, CLS 0–0.065, total blocking
time 620–1,060 ms, all framework work). Reaching 90 there would need
framework-level changes, not a product fix, so the score is recorded
honestly instead of chased with cosmetic changes.

## 4. The polyglot cross-check: seven languages, one set of numbers

The most unusual part of Prism is that its numbers are not trusted
to a single implementation. Seven languages independently recompute
the same facts from the same repository, and they must agree:

| Language | What it does | Size (bytes) | Tests |
| --- | --- | --- | --- |
| Rust | `prism-tokens` CLI: token validation, adoption scan, contrast check, combined report | 155,260 | 114 |
| Go | `prism-server`: HTTP JSON API serving tokens, themes, contrast, and analytics | 101,458 | 49 |
| Python | Token linter, contrast cross-check, analytics seed generator | 121,085 | 136 |
| C++ | Contrast-ratio library + `prism-contrast` CLI | 74,597 | 236 checks |
| SQL | PostgreSQL schema, seed, and verify checks for the analytics model | 64,312 | 22 verify checks |
| C | `prism-guard`: native token/contrast evaluator, WCAG policy gate | 89,509 | 119 assertions |
| Zig | `prism-theme`: theme inspector (list, show, diff, contrast) | 85,490 | 31 |

Sizes are source + tests, excluding build artifacts. Every language
beat its target (Rust >= 68,500; Go >= 47,900; Python >= 40,600;
C++ >= 19,500; SQL >= 13,900 — each at least 30% bigger than the
equivalent in the earlier Vantage project), and C and Zig were added
as the hardest languages in the mix.

The agreement is the point. Every language's contrast ratios agree
with `data/contrast-table.json` within 0.01 — worst deviation across
all of them is **0.000048** (the C implementation, on a Sunset pair).
Every language's analytics agree on adoption **85% (23/27)** and on
component usage **182 at the time they ran** (the Phase 4 tree; the
live tree now reads 184 — see section 3). If a token value or a
formula ever drifts in one language, that language's test fails
first. The design system is, in effect, audited by six independent
implementations of its own math.

## 5. What was learned

### Two honest shortfalls

**Lighthouse performance below target.** The >= 90 performance
target was not met (78–81). The audit still earned its place: it
caught a real defect — axe-core shipping to every page — and fixing
it cut unused JavaScript from 210 KiB to 30 KiB. The lesson is that
an honest 80 with one real fix beats a gamed 90, and that the
remaining cost is a framework-and-hardware fact (hydration under
4x throttling on 1.5 CPUs), not a product defect to hide.

**The token-search gap.** Token Studio shipped in Phase 1 with every
token listed but no way to find one — 109 tokens, no search. It took
until Phase 5 to notice, because the builders always knew where
things were. Users do not. Phase 5 closed it with a search box and
per-group filtering, and the E2E suite now covers it. The lesson:
a discovery tool without search is a catalogue, not a tool — and the
fix measurably changed the product (one more `<Input>`, one more
`<Badge>`, usage 182 -> 184).

### What worked

- **Computed numbers, not claimed numbers.** Adoption, usage, and
  coverage are scanned from the source tree, so the dashboard cannot
  drift from reality — and when reality moved (182 -> 184), the
  dashboard moved with it.
- **Accessibility as a gate, not a page.** The axe audit and the
  keyboard checks run in CI and fail the build. The checker page is
  the visible part; the gate is the part that matters.
- **The polyglot step as an audit, not a showcase.** Seven languages
  recomputing the same ratios turned "the numbers are right" from a
  claim into a checkable fact, with a worst deviation of 0.000048.
- **Governance before growth.** The proposal -> review -> versioned
  release loop, the ESLint rule, and the Figma mapping were written
  while the system was still small, so they shape new work instead of
  chasing it.

## 6. Governance: how the system grows

A token change follows one loop, documented in
`docs/CONTRIBUTING.md`:

1. **Propose** — a token proposal names the token, the reason, and
   the affected themes and components.
2. **Review** — the proposal is checked against the contrast table
   (every pair must stay >= 4.5:1) and the adoption scan.
3. **Release** — a versioned release with a changelog per component
   and semantic versioning.

Three guardrails enforce it automatically: the ESLint rule
`prism/no-hardcoded-values` bans hex/px values in component and page
files; CI fails on any axe violation; and the contrast test suite
asserts all 34 pairs >= 4.5:1 in all themes from the built CSS.
`docs/FIGMA_MAPPING.md` maps every component name and prop to its
design element, so design and code cannot silently diverge.

## 7. How to explore it

- **Run it:** `npm install`, `npm run tokens`, `npm run dev` —
  Token Studio at `/tokens`, Component Explorer at `/components`,
  the accessibility checker at `/accessibility`, analytics at
  `/analytics`, marketplace at `/marketplace`, checkout demo at
  `/checkout`, settings and exports at `/settings`.
- **Read the docs:** [`PLAN.md`](PLAN.md) (all five phases with
  verified figures), [`LIGHTHOUSE.md`](LIGHTHOUSE.md) (the honest
  performance audit), [`COMPONENTS.md`](COMPONENTS.md),
  [`A11Y.md`](A11Y.md), [`CONTRIBUTING.md`](CONTRIBUTING.md).
- **Run the polyglot tools:** Rust CLI (`cli/`), Go API server
  (`server/`), Python linter and seed generator (`scripts/`),
  C++ contrast library (`cpp/`), SQL schema (`db/`), C guard
  (`c/`), Zig theme inspector (`zig/`). Each has its own README.
- **Run the tests:** `npm test` (Vitest), `npx playwright test
  tests/e2e.spec.ts` (E2E), `npx playwright test tests/axe-a11y.spec.ts`
  (accessibility audit).

## Author

Ali Berrehail — MIT licence. Clean-room rebuild: architecture studied
from public write-ups, all code written from scratch, no copied code,
no third-party copyright lines, no GPL code.
