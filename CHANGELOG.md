# Changelog

One section per release; within it, one entry per component or token
group touched. A component with no entry did not change. See
`docs/CONTRIBUTING.md` for the versioning rules.

## 0.3.0 — 4 Dec 2026 (Phase 3: accessibility checker + governance; Phase 4: adoption analytics + theme marketplace)

- Adoption analytics (`/analytics`): token adoption %, component usage
  counts, and theme coverage, all computed from the real token data
  and source tree (pure functions in `src/lib/analytics.ts`, loaded
  by `src/lib/analytics-data.ts`); CSV export at
  `/api/analytics.csv` with exactly the rows the page summarises.
  Demo metrics on `/demo` now use the same computed values — the
  hardcoded "87%" is gone.
- Theme marketplace (`/marketplace`): community themes as JSON files
  (Ocean and Forest ship built in, 14 semantic overrides each);
  pure validator (`src/lib/theme-validator.ts`) rejects unknown keys,
  bad colours, and bad references with the bad key named; preview
  applies a theme without persisting, Apply persists it to
  localStorage and the no-flash init script restores it before first
  paint; upload accepts pasted or file-uploaded theme JSON.
- Second demo product (`/checkout`): Prism Shop checkout — cart
  table, shipping form, payment tabs, confirm modal, toast on order,
  step progress — built only from system components.
- Export settings (`/settings`): real downloads of the Style
  Dictionary pipeline outputs (CSS variables for all themes,
  TypeScript, JS, JSON, iOS Swift, Android colours + dimens) plus
  download of any built-in theme JSON and of the installed
  marketplace theme.
- Shell: footer now reads "Prism 0.3.0 — 10 components, 109 tokens,
  5 themes" (was 0.2.0 / 3 themes while package.json said 0.1.0).
- Table: added the missing `"use client"` directive (it uses
  useState) and made `getRowId` optional, defaulting to the rowKey
  value, so server components can render tables without passing a
  function prop.
- Tests: 75/75 Vitest tests; Playwright axe audit extended to the 4
  new pages (0 violations); visual baselines extended to 9 pages.
- Accessibility checker (`/accessibility`): contrast table computed
  from resolved token values (34 pairs × 3 themes), live per-component
  axe report run in the browser, focus-order visualisation from the
  live DOM, keyboard-trap and Tabs demos.
- Tokens: success/warning/info `on` changed from white to
  neutral-1000 (was 3.19–4.10:1, now 4.93–6.33:1); `text-muted`
  darkened in light (neutral-500 → 600) and lightened in dark
  (neutral-400 → 300); Sunset `success-text`/`warning-text` darkened
  to 900 shades. All 34 contrast pairs now pass AA in all 3 themes;
  the known-gaps list is empty.
- Toast: live region given `role="region"` (axe found `aria-label`
  on a role-less div).
- Shell: wordmark link accessible name now includes the visible text
  (axe found a label/content mismatch).
- Components page: scrollable props tables and usage examples are
  keyboard-focusable (axe found a scrollable region without focus).
- CI: `.github/workflows/ci.yml` — lint, unit tests with coverage,
  build, Storybook build, real-browser axe audit (fails on any
  violation) and keyboard specs.
- ESLint: local rule `prism/no-hardcoded-values` bans hardcoded hex
  colours and px values in component/page files (stories exempt).
- Docs: `docs/CONTRIBUTING.md`, `docs/FIGMA_MAPPING.md`,
  `docs/A11Y.md` Phase 3 results, this changelog.

## 0.2.0 — 4 Dec 2026 (Phase 2: component library + Storybook + Style Dictionary)

- Library: 10 components (Button, Badge, Card, Input, Select, Table,
  Modal, Toast, Tabs, Progress), all with Storybook stories
  (autodocs + a11y addon).
- Tokens: Style Dictionary v4 emits 5 platform outputs (CSS,
  TypeScript, JS, iOS Swift, Android XML); 109 tokens × 3 themes.
- Tokens: dark `interactive.on` override fixed the dark primary
  button (was 1.85:1, now 9.67:1); new `*.text` tokens fixed
  Badge/Toast tone text (was 2.04–3.91:1).
- Tests: 43/43 Vitest tests; coverage 97.29% statements.
- Axe baseline: 0 violations per component (jsdom); Playwright visual
  baselines 6/6.
