# Design System — rules

Non-negotiable rules for this system. They are enforced by the token
compiler, the linter (Phase 3), and review — not by convention alone.

## Tokens

- Three tiers, one direction: **primitive → semantic → component**.
  A component never references a primitive token.
- Tokens live in `tokens/` as DTCG JSON (`$type`, `$value`). References
  use `{path.to.token}` syntax and are resolved by the compiler.
- Never use pure white (`#ffffff` as a surface is the single allowed
  exception for the light theme's base surface) or pure black for
  surfaces — use off-white and dark gray.
- A new theme is a new JSON file of semantic overrides, never a code
  change. Override only what changes; everything else inherits.
- Run `npm run tokens` after any token change. Never edit
  `src/app/tokens.css` by hand — it is generated.

## Tailwind

- Tailwind v4, CSS-first: the `@theme` block in `globals.css` maps
  semantic token variables to utilities (`bg-surface`, `text-ink`,
  `bg-brand`, `border-line`…). There is no `tailwind.config.js`.
- Components use token utilities only. No hardcoded hex, no hardcoded
  px values in component files (enforced by an ESLint rule in Phase 3).
- Spacing uses the spacing scale; radius uses the radius scale; type
  uses the type scale.

## Components

- One folder per component under `src/components/ui/`: component file,
  stories (Phase 2), barrel export.
- Props are typed; variants and sizes are explicit unions — no free-form
  `className` overrides from consumers.
- Every component has a documented accessibility contract: keyboard
  behaviour, focus handling, contrast pair, and screen-reader behaviour.
- Prefer native elements (`<button>`, `<input>`, `<select>`) over divs
  with handlers. Interactive components use headless primitives (Radix,
  Phase 2) for correct behaviour.

## Accessibility (WCAG 2.2 AA target)

- Text contrast ≥ 4.5:1 in every theme; large text ≥ 3:1.
- Every interactive element is keyboard-operable with a visible focus
  ring (`:focus-visible`, 2px, brand colour).
- Icon-only controls have an `aria-label`. Toggle groups use
  `aria-pressed`. Navigation uses `aria-current="page"`.
- A skip link is the first focusable element on every page.
- The wordmark is one `aria-label`, not one announcement per letter.

## Brand

- The brand is **text, not an image**. The wordmark is real text in
  Press Start 2P (local `@font-face`, never hotlinked), one colour per
  letter. No banner image anywhere — not in the README, not in the app.
- The README title is plain text.

## Theming

- Themes are data: `data-theme` on `<html>` swaps the semantic token
  layer. The choice persists in localStorage and is applied before
  first paint by a synchronous script (no flash).
- Interactive colours must keep 4.5:1 contrast with their "on" text in
  every theme.
