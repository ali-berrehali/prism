import { describe, expect, it } from "vitest";
import { createMemoryProvider } from "../data-provider";
import { createComponentProvider, COMPONENT_SEED } from "../component-data";

type Row = { id: string; category: string; name: string };

const SEED: Row[] = [
  { id: "a", category: "Form", name: "Alpha" },
  { id: "b", category: "Data display", name: "Beta" },
  { id: "c", category: "Form", name: "Gamma" },
];

describe("createMemoryProvider", () => {
  function provider() {
    return createMemoryProvider<Row, Omit<Row, "id">>(SEED, (input, id) => ({ ...input, id }));
  }

  it("lists all rows with a total", async () => {
    const result = await provider().list();
    expect(result.total).toBe(3);
    expect(result.items).toHaveLength(3);
  });

  it("filters by category and query, and paginates", async () => {
    const p = provider();
    expect((await p.list({ category: "Form" })).total).toBe(2);
    expect((await p.list({ query: "beta" })).items.map((r) => r.id)).toEqual(["b"]);
    expect((await p.list({ limit: 2, offset: 1 })).items.map((r) => r.id)).toEqual(["b", "c"]);
  });

  it("gets one row by id, null when missing", async () => {
    const p = provider();
    expect((await p.getOne("b"))?.name).toBe("Beta");
    expect(await p.getOne("missing")).toBeNull();
  });

  it("creates, updates, and deletes rows", async () => {
    const p = provider();
    const created = await p.create({ category: "Form", name: "Delta" });
    expect(created.id).toMatch(/^custom-/);
    expect((await p.list()).total).toBe(4);
    const updated = await p.update(created.id, { name: "Delta 2" });
    expect(updated?.name).toBe("Delta 2");
    expect(await p.update("missing", { name: "x" })).toBeNull();
    expect(await p.delete(created.id)).toBe(true);
    expect(await p.delete(created.id)).toBe(false);
    expect((await p.list()).total).toBe(3);
  });
});

describe("component provider", () => {
  it("seeds all ten components with docs", async () => {
    const p = createComponentProvider();
    const { items, total } = await p.list();
    expect(total).toBe(10);
    expect(items.map((c) => c.id)).toEqual([
      "button",
      "badge",
      "card",
      "input",
      "select",
      "table",
      "modal",
      "toast",
      "tabs",
      "progress",
    ]);
    for (const entry of items) {
      expect(entry.props.length).toBeGreaterThan(0);
      expect(entry.example.length).toBeGreaterThan(0);
      expect(entry.a11y.length).toBeGreaterThan(0);
    }
  });

  it("finds one component and filters by category", async () => {
    const p = createComponentProvider();
    expect((await p.getOne("modal"))?.name).toBe("Modal");
    const forms = await p.list({ category: "Form" });
    expect(forms.items.map((c) => c.id).sort()).toEqual(["button", "input", "select"]);
  });

  it("seed and provider agree on the catalogue size", () => {
    expect(COMPONENT_SEED).toHaveLength(10);
  });

  it("creates a component through the provider's id mapper", async () => {
    const p = createComponentProvider();
    const created = await p.create({
      name: "Spinner",
      category: "Feedback",
      description: "Indeterminate loading indicator.",
      props: [],
      example: "<Spinner />",
      a11y: ["Use role=status."],
    });
    expect(created.id).toBe("custom-11");
    expect((await p.getOne("custom-11"))?.name).toBe("Spinner");
  });
});
