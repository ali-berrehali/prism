# Research — Prism (Design System as a Product)

Architecture studied from public write-ups only. No code was copied;
every concept below was re-implemented from scratch in this repo.

## Sources

- Style Dictionary architecture docs (styledictionary.com/info/architecture)
  and "Style Dictionary Is a Compiler for Design Decisions" (luis-ux.com)
- "Token Tooling Ecosystem (Style Dictionary, Storybook)" (uiuxatlas.com)
- "Building an Enterprise Design System with 50+ Components"
  (sadamkhan.spiralsync.com)
- "Scalable Design Systems: Tailwind, Tokens & Storybook" (blog.eduonix.com)
- "Building a Design System: React, Storybook, and Design Tokens"
  (modernsoftworks.com)
- Design-system skill reference (skillhub.club) — token hierarchy, theming,
  CVA variants, compound components, headless UI

## 1. Style Dictionary: the token compiler

Style Dictionary (Amazon, open source) is a build system that turns design
token JSON into platform-specific output. Its pipeline is nine stages:

1. Parse the config
2. Find all token files (`include` / `source` globs)
3. Parse token files into JS objects
4. Deep-merge them into one dictionary
5. Run preprocessors over the dictionary
6. Transform tokens (anything with a `value` key)
7. Resolve references (`{color.blue.500}`)
8. Format into files (CSS variables, Swift, Kotlin, JS constants…)
9. Run post-build actions

The key mental model (Luis Vargas): Style Dictionary is a **compiler for
design decisions**. Parsing builds an internal representation, transform
passes are compiler passes (each does one thing, at a defined point), and
formatters are code generators. Version 4 made the pipeline explicit in
the config and natively supports the W3C DTCG format (`$type`, `$value`).

**What we took:** our own tiny compiler (`scripts/build-tokens.mjs`)
implements the same shape — parse → deep-merge → resolve references →
emit — with zero dependencies, emitting CSS custom properties per theme.
The real Style Dictionary package replaces it in Phase 2, when we need
multi-platform output (CSS + TypeScript constants + iOS/Android).

## 2. Three-tier token architecture

Modern practice organises tokens in three layers:

| Tier | Also called | Example | Value |
| --- | --- | --- | --- |
| Primitive | Global / raw | `color.violet.500` | `#7c3aed` |
| Semantic | Alias / decision | `color.interactive.default` | `{color.violet.500}` |
| Component | Specific | `button.background.default` | `{color.interactive.default}` |

Rules that every source agrees on:

- Tokens flow one direction: primitive → semantic → component. Never
  reference primitives in components; the semantic layer is themable.
- `outputReferences: true` preserves the alias chain in the emitted CSS
  (`var(--color-interactive-default)` referencing
  `var(--color-violet-500)`) instead of flattening everything to hex.
- The DTCG spec (stable 2024) defines standard `$type` values: `color`,
  `dimension`, `fontFamily`, `fontWeight`, `duration`, `cubicBezier`,
  `number`, `strokeStyle`, `border`, `transition`, `shadow`, `gradient`,
  `typography`.

**What we took:** exactly this hierarchy. `tokens/primitives/` holds raw
values; `tokens/semantic/` holds aliases; components read semantic
variables only, through Tailwind utilities mapped in `globals.css`.

## 3. Theming as data, not code

- CSS custom properties are the runtime bridge between tokens and themes.
  Changing `data-theme` on a parent element re-skins everything inside.
- Dark mode = swap the semantic tokens. Use off-white / dark gray, never
  pure white / pure black.
- Multi-brand theming = override semantic tokens per brand, applied via
  CSS custom properties at runtime.
- Theme flash on load (FOUC) is prevented by injecting a synchronous
  theme script before the body renders.
- Tailwind v4 is CSS-first: the `@theme` block in CSS replaces
  `tailwind.config.js`.

**What we took:** `:root` (light) + `[data-theme="dark"]` +
`[data-theme="sunset"]` blocks emitted by our compiler; a
`beforeInteractive` script applies the saved theme before first paint;
Tailwind `@theme` maps semantic variables to utilities (`bg-surface`,
`text-ink`, `bg-brand`…).

## 4. Storybook as the single source of truth

Every source agrees Storybook is where a system lives or dies:

- Interactive playground with all prop combinations
- Copy-paste code snippets for common use cases
- Docs (autodocs) generated from the actual components
- `@storybook/addon-a11y` shows violations while developing
- Visual regression via Chromatic (screenshot comparison between versions)
- Foundations sections: colours, semantic tokens, typography, spacing,
  radius, shadows, icons, motion, breakpoints

**What we took for Phase 1:** a Component Explorer page inside the app
itself (live props + usage snippet + accessibility contract per
component). Storybook itself is a Phase 2 deliverable — the explorer
proves the concept first, without the heavy install in the first slice.

## 5. Component API design

- Strict contract per component: props typed with discriminated unions
  to prevent invalid states.
- CVA (`cva()`) for variant + size combinations, type-safe with
  `VariantProps`, paired with a `cn()` utility.
- Compound components (`Modal.Header`, `Modal.Body`) — composition over
  configuration, shared context for implicit state.
- Headless UI: Radix primitives + Tailwind classes — accessibility
  built in, bring your own styles.
- Folder per component: component file, styles, stories, barrel export.
  Tokens live separately because every component consumes them.

**What we took:** typed variant/size records on Button (no dependency
yet — CVA arrives with the full library in Phase 2); one folder per
component under `src/components/ui/`; Radix primitives planned for
Phase 2 interactive components (Modal, Select, Tabs).

## 6. Accessibility architecture (three layers)

1. **Build-time:** every component gets axe tests in CI; a component
   cannot merge without passing.
2. **Storybook-level:** `@storybook/addon-a11y` for interactive checks.
3. **Runtime:** semantic HTML, visible focus rings, 4.5:1 contrast on
   text, keyboard operability.

**What we took for Phase 1:** native `<button>` elements, a global
`:focus-visible` rule, `aria-pressed` on toggle groups, `aria-label` on
the wordmark and icon-only buttons, skip link, and `aria-current="page"`
on navigation. Automated axe checks are a Phase 2/3 deliverable.

## 7. Adoption and governance (the case-study angle)

The enterprise write-up is explicit: a system succeeds on adoption, not
on components. Its levers were Storybook documentation, ESLint rules
that ban hardcoded values, cross-team governance, a Figma-to-code
mapping document, and a changelog tied to component versions. Measurable
outcomes for the case study: token adoption %, a11y violations, time to
build a screen, theme coverage.

**What we took:** the case study will measure token adoption, a11y
score, and build-time before/after. Phase 2 adds the ESLint rule that
bans hardcoded hex/px values in component files.

## What this project is NOT

- Not a fork or copy of any existing system (no Radix Themes, no MUI,
  no Chakra code). References were studied for architecture only.
- Not a static Figma file. The system ships as a running Next.js
  product with a Token Studio, Component Explorer, Theme Builder, and
  a demo product consuming it end to end.
