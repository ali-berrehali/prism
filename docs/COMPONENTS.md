# Components — Prism

Ten components, all written from scratch in this repo. Every component
reads semantic tokens only (via Tailwind utilities mapped in
`src/app/globals.css`) — no hardcoded colours, no hardcoded sizes.
Each component ships with a Storybook story (`src/components/ui/*.stories.tsx`,
autodocs + a11y addon), unit + axe tests (`src/components/ui/__tests__/`),
and a catalogue entry in the data provider (`src/lib/component-data.ts`).

The Component Explorer (`/components`) renders from the provider, not
from hardcoded page sections — adding a component is adding data.

## Data provider

`src/lib/data-provider.ts` defines the typed interface every catalogue
uses (same pattern as Vantage/Vexia):

```ts
interface DataProvider<T, TCreate, TUpdate = Partial<TCreate>> {
  list(params?: ListParams): Promise<ListResult<T>>;
  getOne(id: string): Promise<T | null>;
  create(input: TCreate): Promise<T>;
  update(id: string, patch: TUpdate): Promise<T | null>;
  delete(id: string): Promise<boolean>;
}
```

`createMemoryProvider(seed, build)` is the in-memory implementation;
`createComponentProvider()` in `src/lib/component-data.ts` seeds it with
the ten component entries. A real backend would be a second
implementation of the same interface — the explorer page would not change.

## Button

Props: `variant` (`primary` | `secondary` | `ghost` | `danger`, default
`primary`), `size` (`sm` | `md` | `lg`, default `md`), `disabled`,
`type` — plus all native `<button>` props.

```tsx
<Button variant="primary" size="md">Save changes</Button>
```

Accessibility contract: native `<button>` — keyboard focus, Enter/Space
activation, and disabled state are free. Visible focus ring from the
global `:focus-visible` rule (2px, brand colour). Primary pairs brand
background with brand-on text (5.70:1 light, 9.67:1 dark — see
`docs/A11Y.md`). Never use a `div` with an onClick as a button.

## Badge

Props: `tone` (`neutral` | `brand` | `success` | `warning` | `danger` |
`info`, default `neutral`), `children`.

```tsx
<Badge tone="success">Shipped</Badge>
```

Accessibility contract: text only — no colour-only meaning, the label
always carries the status. Tones use semantic muted backgrounds with the
AA-safe `*-text` token (4.51:1–6.59:1 light, 5.06:1–6.38:1 dark). Do not
put interactive elements inside a Badge.

## Card

Props: `children`, `className` (extra layout classes).

```tsx
<Card>
  <p>Grouped content goes here.</p>
</Card>
```

Accessibility contract: a plain `<section>` — give it a heading inside
when it forms a landmark-worthy group. Do not nest interactive cards;
keep one action per card or use explicit buttons.

## Input

Props: `label` (required), `hint`, `error`, `size` (`sm` | `md` | `lg`,
default `md`) — plus all native `<input>` props.

```tsx
<Input label="Workspace name" hint="Shown to every member." placeholder="Acme" />
```

Accessibility contract: label is always visible — never
placeholder-only. Errors use `aria-invalid` plus `aria-describedby`
and `role="alert"`, so they are announced. Focus ring from the global
`:focus-visible` rule.

## Select

Props: `label` (required), `options` (`{ value, label, disabled? }[]`),
`placeholder` (disabled first option), `hint`, `error` — plus all native
`<select>` props.

```tsx
<Select label="Theme" placeholder="Choose a theme" options={[
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
]} />
```

Accessibility contract: native `<select>` — arrows, type-ahead, and
Enter/Space work without custom code. Label is always visible; errors
announced via `aria-describedby`. Do not replace with a custom listbox
unless you can match native behaviour.

## Table

Props: `caption` (required, screen-reader description), `columns`
(`{ key, header, sortable?, render? }[]`), `rows`, `rowKey` (column
rendered as `<th scope="row">`), `getRowId`.

```tsx
<Table caption="Release history" columns={columns} rows={rows}
  rowKey="version" getRowId={(r) => r.version} />
```

Accessibility contract: real `<table>` with `<th scope="col">` headers
and a `<caption>`. Sortable headers are real `<button>`s with
`aria-sort` on the `<th>`. Row headers use `<th scope="row">` so screen
readers announce the row identity. Horizontal scroll container keeps
wide tables usable at 320px.

## Modal

Props: `open`, `title` (the accessible name), `onClose`, `children`,
`closeLabel` (default `"Close dialog"`).

```tsx
<Modal open={open} title="Delete workspace?" onClose={() => setOpen(false)}>
  <p>This cannot be undone.</p>
</Modal>
```

Accessibility contract: `role="dialog"` + `aria-modal="true"`; the title
is the accessible name. Focus is trapped with Tab cycling; Escape
closes; focus returns to the trigger. Never open a modal from inside
another modal.

## Toast

API: `useToast()` inside `<ToastProvider>` — `toast(message, tone?)`
with `tone` in `success` | `info` | `warning` | `danger` (default
`info`); `dismiss(id)` removes one toast. Toasts auto-dismiss after
5 seconds.

```tsx
const { toast } = useToast();
toast("Workspace saved.", "success");
```

Accessibility contract: a single `aria-live="polite"` region —
announcements without stealing focus. Each toast has a dismiss button
with an accessible name. Auto-dismiss is 5 seconds; do not put
essential actions only in a toast.

## Tabs

Props: `tabs` (`{ id, label, content }[]`), `defaultTab` (default:
first tab).

```tsx
<Tabs tabs={[
  { id: "tokens", label: "Tokens", content: <p>…</p> },
  { id: "themes", label: "Themes", content: <p>…</p> },
]} />
```

Accessibility contract: `role="tablist"` / `tab` / `tabpanel` with
`aria-controls` and `aria-labelledby` wiring. Arrow keys move between
tabs (Home/End jump); roving tabindex keeps one tab stop. Activation is
automatic on focus — do not require a second Enter press.

## Progress

Props: `value` (number 0–100, clamped), `label` (the accessible name),
`showValue` (default `true`).

```tsx
<Progress value={68} label="Token adoption" />
```

Accessibility contract: `role="progressbar"` with
`aria-valuemin`/`max`/`now` — announced once, from the role. The bar
fill is `aria-hidden`; the value is never colour-only (text % shown).
For indeterminate work use a spinner with `role="status"` instead.
