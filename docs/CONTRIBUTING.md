# Contributing to Prism

Prism is a design system shipped as a product: tokens, components, and
themes that run as a real app. Every change goes through the workflow
below — no direct pushes to `main` with unreviewed token or component
changes.

## Token proposal → review → versioned release

Tokens are the system's API. Changing one re-skins every product on
the system, so token changes are the most reviewed changes in the repo.

1. **Propose.** Open an issue (or a PR with the `token` label)
   describing the token, the problem it solves, and the values per
   theme. New tokens start as a *proposal*: add them to
   `tokens/primitives/` (raw values) or `tokens/semantic/` (aliases)
   and show the before/after contrast ratios for every pair the token
   touches — run `npm run tokens` and check
   `src/lib/__tests__/contrast.test.ts`.
2. **Review.** A proposal needs two checks before it merges:
   - Contrast: every pair in `src/lib/contrast.ts` (`CONTRAST_PAIRS`)
     still reaches WCAG 2.2 AA (4.5:1) in light, dark, and Sunset.
     The test fails the build otherwise — there is no known-gaps list.
   - Tokens only: the change introduces no hardcoded hex or px values
     in component/page files. The local rule
     `prism/no-hardcoded-values` (see `eslint-rules/`) fails lint on
     them. Stories (`*.stories.tsx`) are exempt — they are examples.
3. **Release.** Token changes ship in a versioned release (below).
   Never edit the generated outputs by hand: `src/app/tokens.css` and
   everything under `build/style-dictionary/` are produced by
   `npm run tokens` (Style Dictionary). If the built output and the
   sources disagree, the contrast suite's source-vs-built check fails.

## Component workflow

1. Add or change the component in `src/components/ui/`, with stories
   in `*.stories.tsx` (Storybook autodocs + a11y addon).
2. Describe it as data in `src/lib/component-data.ts` (props, example,
   accessibility contract) — the Component Explorer renders from there.
3. Add Vitest + Testing Library tests in
   `src/components/ui/__tests__/`, including an axe run via
   `src/test/axe.ts` (`expectNoAxeViolations`). Colour-contrast is
   covered by the token contrast tests, not by jsdom axe runs.
4. Check the live page: the accessibility checker (`/accessibility`)
   runs axe-core in the browser per component and shows the real
   violation count. A component cannot merge with violations — CI runs
   the real-browser axe audit (`tests/axe-a11y.spec.ts`) and fails on
   any violation.
5. Keyboard behaviour (focus trap, roving tabindex, arrow/Home/End
   keys) gets a real-browser test in `tests/keyboard-a11y.spec.ts`.

## Versioning (semantic versioning)

- **Major (1.0.0):** a token is removed or renamed, a component prop
  is removed or changes type, or a theme is removed. Consumers must
  change code.
- **Minor (0.2.0):** a new token, component, theme, or prop is added
  in a backwards-compatible way.
- **Patch (0.2.1):** a token *value* fix (e.g. a contrast fix), a bug
  fix, or docs only. No API change.

## Changelog per component

`CHANGELOG.md` keeps one section per release, and within it one entry
per component or token group touched, in this form:

```
## 0.3.0 — 4 Dec 2026
- Button: no change.
- Badge: neutral tone now uses the darker muted text token (contrast fix).
- Tokens: success/warning/info `on` changed to neutral-1000 (was white);
  `text-muted` darkened in light/dark; Sunset tone text darkened.
  All 34 contrast pairs now pass AA in all 3 themes.
```

A release with no entry for a component means that component did not
change — do not write "no change" lines for every component; list only
what changed, plus a `Tokens:` line when tokens changed.

## Checks before you push

```bash
npm run tokens          # rebuild tokens from tokens/
npm run lint            # ESLint, incl. the token-only rule
npm test                # Vitest + axe (jsdom)
npm run test:coverage   # coverage must stay ≥ 80% on component/data layers
npm run build           # production build
npm run build-storybook # Storybook must build
npm run visual          # Playwright visual baselines (needs npm run build first)
npx playwright test tests/axe-a11y.spec.ts tests/keyboard-a11y.spec.ts
```

Visual baselines live in `tests/visual.spec.ts-snapshots/`. If a change
is intended to alter a screenshot (a token value fix, for example),
update them deliberately with
`npx playwright test --update-snapshots` and say so in the PR —
never update baselines to hide an unintended change.

## Ground rules

- Clean-room: all code is written from scratch. No copying from other
  projects, no third-party copyright lines, no GPL/AGPL code.
- English only, everywhere — code, UI, README, docs, plans.
- The brand is text, not an image: the PRISM wordmark is real text in
  Press Start 2P (local font file, never hotlinked). No banner image.
- Accessibility is a release gate, not a follow-up: WCAG 2.2 AA,
  axe 0 in jsdom and in the real browser, contrast enforced by test.
