/**
 * Component catalogue — the explorer's data. Each entry describes one
 * component as data (props, usage example, accessibility contract), so
 * the explorer page renders from the provider instead of hardcoding
 * sections. Served by the in-memory provider in component-provider.ts.
 */

import type { DataProvider } from "./data-provider";
import { createMemoryProvider } from "./data-provider";

export type ComponentProp = {
  name: string;
  type: string;
  defaultValue: string;
  description: string;
};

export type ComponentEntry = {
  id: string;
  name: string;
  category: "Form" | "Feedback" | "Navigation" | "Data display" | "Layout";
  description: string;
  props: ComponentProp[];
  example: string;
  a11y: string[];
};

export type ComponentCreate = Omit<ComponentEntry, "id">;

export const COMPONENT_SEED: ComponentEntry[] = [
  {
    id: "button",
    name: "Button",
    category: "Form",
    description:
      "Triggers an action. Four variants, three sizes, honest disabled state.",
    props: [
      { name: "variant", type: '"primary" | "secondary" | "ghost" | "danger"', defaultValue: '"primary"', description: "Visual intent of the action." },
      { name: "size", type: '"sm" | "md" | "lg"', defaultValue: '"md"', description: "Height and padding scale." },
      { name: "disabled", type: "boolean", defaultValue: "false", description: "Disables the button and removes it from the tab order." },
      { name: "type", type: '"button" | "submit" | "reset"', defaultValue: '"button"', description: "Native button type." },
    ],
    example: `<Button variant="primary" size="md">\n  Save changes\n</Button>`,
    a11y: [
      "Native <button> — keyboard focus, Enter/Space activation, and disabled state are free.",
      "Visible focus ring from the global :focus-visible rule (2px, brand colour).",
      "Primary pairs brand background with brand-on text (WCAG 2.2 AA).",
      "Never use a div with an onClick as a button.",
    ],
  },
  {
    id: "badge",
    name: "Badge",
    category: "Data display",
    description: "A small status pill. Six tones, all mapped to semantic tokens.",
    props: [
      { name: "tone", type: '"neutral" | "brand" | "success" | "warning" | "danger" | "info"', defaultValue: '"neutral"', description: "Semantic tone of the status." },
      { name: "children", type: "ReactNode", defaultValue: "—", description: "The short label text." },
    ],
    example: `<Badge tone="success">Shipped</Badge>`,
    a11y: [
      "Text only — no colour-only meaning: the label always carries the status.",
      "Tones use semantic muted backgrounds so text contrast holds in every theme.",
      "Do not put interactive elements inside a Badge.",
    ],
  },
  {
    id: "card",
    name: "Card",
    category: "Layout",
    description: "A bordered surface container for grouping related content.",
    props: [
      { name: "children", type: "ReactNode", defaultValue: "—", description: "Content inside the card." },
      { name: "className", type: "string", defaultValue: '""', description: "Extra layout classes (spacing, grid span)." },
    ],
    example: `<Card>\n  <p>Grouped content goes here.</p>\n</Card>`,
    a11y: [
      "A plain <section> — give it a heading inside when it forms a landmark-worthy group.",
      "Do not nest interactive cards; keep one action per card or use explicit buttons.",
    ],
  },
  {
    id: "input",
    name: "Input",
    category: "Form",
    description:
      "A labelled text field with hint and error states. The label is always visible.",
    props: [
      { name: "label", type: "string", defaultValue: "—", description: "Visible label, wired to the field with htmlFor." },
      { name: "hint", type: "string", defaultValue: "—", description: "Help text shown under the field." },
      { name: "error", type: "string", defaultValue: "—", description: "Error text; sets aria-invalid and role=alert." },
      { name: "size", type: '"sm" | "md" | "lg"', defaultValue: '"md"', description: "Height and text scale." },
    ],
    example: `<Input label="Workspace name" hint="Shown to every member." placeholder="Acme" />`,
    a11y: [
      "Label is always visible — never placeholder-only.",
      "Errors use aria-invalid plus aria-describedby and role=alert, so they are announced.",
      "Focus ring from the global :focus-visible rule.",
    ],
  },
  {
    id: "select",
    name: "Select",
    category: "Form",
    description:
      "A native <select> styled with tokens — full keyboard and screen-reader behaviour for free.",
    props: [
      { name: "label", type: "string", defaultValue: "—", description: "Visible label, wired to the field." },
      { name: "options", type: "SelectOption[]", defaultValue: "—", description: "{ value, label, disabled? } per option." },
      { name: "placeholder", type: "string", defaultValue: "—", description: "Disabled first option prompting a choice." },
      { name: "error", type: "string", defaultValue: "—", description: "Error text; sets aria-invalid and role=alert." },
    ],
    example: `<Select label="Theme" placeholder="Choose a theme" options={[\n  { value: "light", label: "Light" },\n  { value: "dark", label: "Dark" },\n]} />`,
    a11y: [
      "Native <select>: arrows, type-ahead, Enter/Space all work without custom code.",
      "Label is always visible; errors announced via aria-describedby.",
      "Do not replace with a custom listbox unless you can match native behaviour.",
    ],
  },
  {
    id: "table",
    name: "Table",
    category: "Data display",
    description:
      "A semantic table with a caption and sortable columns. Sorting is client-side and stable.",
    props: [
      { name: "caption", type: "string", defaultValue: "—", description: "Screen-reader caption describing the table." },
      { name: "columns", type: "TableColumn<T>[]", defaultValue: "—", description: "{ key, header, sortable?, render? } per column." },
      { name: "rows", type: "T[]", defaultValue: "—", description: "Row data objects." },
      { name: "rowKey", type: "string", defaultValue: "—", description: "Column rendered as the <th scope=row> row header." },
      { name: "getRowId", type: "(row: T) => string", defaultValue: "rowKey value", description: "Stable key for each row. Optional — defaults to the rowKey column value." },
    ],
    example: `<Table caption="Release history" columns={columns} rows={rows} rowKey="version" getRowId={(r) => r.version} />`,
    a11y: [
      "Real <table> with <th scope=col> headers and a <caption>.",
      "Sortable headers are real <button>s with aria-sort on the <th>.",
      "Row headers use <th scope=row> so screen readers announce the row identity.",
      "Horizontal scroll container keeps wide tables usable at 320px.",
    ],
  },
  {
    id: "modal",
    name: "Modal",
    category: "Feedback",
    description:
      "A focus-trapped dialog. Focus moves in on open and returns to the trigger on close.",
    props: [
      { name: "open", type: "boolean", defaultValue: "—", description: "Whether the dialog is shown." },
      { name: "title", type: "string", defaultValue: "—", description: "Dialog title, used as the accessible name." },
      { name: "onClose", type: "() => void", defaultValue: "—", description: "Called on Escape, overlay click, or the close button." },
      { name: "children", type: "ReactNode", defaultValue: "—", description: "Dialog body content." },
    ],
    example: `<Modal open={open} title="Delete workspace?" onClose={() => setOpen(false)}>\n  <p>This cannot be undone.</p>\n</Modal>`,
    a11y: [
      "role=dialog + aria-modal=true; the title is the accessible name.",
      "Focus is trapped with Tab cycling; Escape closes; focus returns to the trigger.",
      "Never open a modal from inside another modal.",
    ],
  },
  {
    id: "toast",
    name: "Toast",
    category: "Feedback",
    description:
      "Non-modal status feedback announced via a polite live region, auto-dismissed after 5 seconds.",
    props: [
      { name: "toast", type: "(message: string, tone?: ToastTone) => void", defaultValue: "—", description: "Shows a toast; from useToast() inside <ToastProvider>." },
      { name: "tone", type: '"success" | "info" | "warning" | "danger"', defaultValue: '"info"', description: "Semantic tone of the message." },
      { name: "dismiss", type: "(id: number) => void", defaultValue: "—", description: "Dismisses one toast by id." },
    ],
    example: `const { toast } = useToast();\ntoast("Workspace saved.", "success");`,
    a11y: [
      "Single aria-live=polite region: announcements without stealing focus.",
      "Each toast has a dismiss button with an accessible name.",
      "Auto-dismiss is 5 seconds; do not put essential actions only in a toast.",
    ],
  },
  {
    id: "tabs",
    name: "Tabs",
    category: "Navigation",
    description:
      "Roving-tabindex tab list with arrow-key navigation and automatic activation.",
    props: [
      { name: "tabs", type: "TabItem[]", defaultValue: "—", description: "{ id, label, content } per tab." },
      { name: "defaultTab", type: "string", defaultValue: "first tab", description: "Id of the initially selected tab." },
    ],
    example: `<Tabs tabs={[\n  { id: "tokens", label: "Tokens", content: <p>…</p> },\n  { id: "themes", label: "Themes", content: <p>…</p> },\n]} />`,
    a11y: [
      "role=tablist/tab/tabpanel with aria-controls and aria-labelledby wiring.",
      "Arrow keys move between tabs (Home/End jump); roving tabindex keeps one tab stop.",
      "Activation is automatic on focus — do not require a second Enter press.",
    ],
  },
  {
    id: "progress",
    name: "Progress",
    category: "Feedback",
    description:
      "A determinate progress bar with a visible label and percentage.",
    props: [
      { name: "value", type: "number", defaultValue: "—", description: "Progress 0–100; clamped automatically." },
      { name: "label", type: "string", defaultValue: "—", description: "Visible label, used as the accessible name." },
      { name: "showValue", type: "boolean", defaultValue: "true", description: "Show the numeric percentage next to the label." },
    ],
    example: `<Progress value={68} label="Token adoption" />`,
    a11y: [
      "role=progressbar with aria-valuemin/max/now — announced once, from the role.",
      "The bar fill is aria-hidden; the value is never colour-only (text % shown).",
      "For indeterminate work use a spinner with role=status instead.",
    ],
  },
];

export function createComponentProvider(
  seed: ComponentEntry[] = COMPONENT_SEED,
): DataProvider<ComponentEntry, ComponentCreate> {
  return createMemoryProvider<ComponentEntry, ComponentCreate>(seed, (input, id) => ({
    ...input,
    id,
  }));
}
