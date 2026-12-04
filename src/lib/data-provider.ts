/**
 * Typed data-provider interface — the same pattern as Vantage/Vexia.
 *
 * The explorer never hardcodes components: it asks a provider for the
 * catalogue (list), one entry (getOne), and can create/update/delete
 * entries (used by the Theme Builder's custom-component drafts and by
 * tests). Demo data is one provider implementation; a real backend
 * would be another.
 */

export type ListParams = {
  query?: string;
  category?: string;
  limit?: number;
  offset?: number;
};

export type ListResult<T> = {
  items: T[];
  total: number;
};

export interface DataProvider<T, TCreate, TUpdate = Partial<TCreate>> {
  list(params?: ListParams): Promise<ListResult<T>>;
  getOne(id: string): Promise<T | null>;
  create(input: TCreate): Promise<T>;
  update(id: string, patch: TUpdate): Promise<T | null>;
  delete(id: string): Promise<boolean>;
}

/** A tiny in-memory provider — the demo implementation. */
export function createMemoryProvider<T extends { id: string }, TCreate>(
  seed: T[],
  build: (input: TCreate, id: string) => T,
): DataProvider<T, TCreate> {
  let rows = [...seed];
  let counter = rows.length + 1;

  return {
    async list(params = {}) {
      let filtered = rows;
      if (params.category) {
        filtered = filtered.filter(
          (row) => (row as { category?: string }).category === params.category,
        );
      }
      if (params.query) {
        const q = params.query.toLowerCase();
        filtered = filtered.filter((row) =>
          JSON.stringify(row).toLowerCase().includes(q),
        );
      }
      const total = filtered.length;
      const offset = params.offset ?? 0;
      const limit = params.limit ?? total;
      return { items: filtered.slice(offset, offset + limit), total };
    },
    async getOne(id) {
      return rows.find((row) => row.id === id) ?? null;
    },
    async create(input) {
      const row = build(input, `custom-${counter++}`);
      rows = [...rows, row];
      return row;
    },
    async update(id, patch) {
      const index = rows.findIndex((row) => row.id === id);
      if (index === -1) return null;
      const updated = { ...rows[index], ...patch };
      rows = [...rows.slice(0, index), updated, ...rows.slice(index + 1)];
      return updated;
    },
    async delete(id) {
      const before = rows.length;
      rows = rows.filter((row) => row.id !== id);
      return rows.length < before;
    },
  };
}
