"use client";

import type { ReactNode } from "react";
import { useState } from "react";

/**
 * Table — a semantic <table> with an accessible caption. Sortable
 * columns render a real <button> in the header cell with aria-sort on
 * the <th>; sorting is client-side and stable. Row headers use <th
 * scope="row"> where a rowKey column is given.
 */

export type TableColumn<T> = {
  key: string;
  header: string;
  sortable?: boolean;
  render?: (row: T) => ReactNode;
};

export type TableProps<T> = {
  caption: string;
  columns: TableColumn<T>[];
  rows: T[];
  /** Key of the column that identifies the row (rendered as a row header). */
  rowKey?: string;
  /**
   * Stable key for each row. Optional: defaults to the rowKey column
   * value, so server components can use Table without passing a
   * function prop (functions cannot cross the server/client boundary).
   */
  getRowId?: (row: T) => string;
};

type SortState = { key: string; direction: "ascending" | "descending" } | null;

function compareValues(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

export function Table<T extends Record<string, unknown>>({
  caption,
  columns,
  rows,
  rowKey,
  getRowId,
}: TableProps<T>) {
  const [sort, setSort] = useState<SortState>(null);
  const idKey = rowKey ?? columns[0]?.key ?? "";
  const getId = getRowId ?? ((row: T) => String(row[idKey] ?? ""));

  const sorted = sort
    ? [...rows].sort((a, b) => {
        const result = compareValues(a[sort.key], b[sort.key]);
        return sort.direction === "ascending" ? result : -result;
      })
    : rows;

  function toggleSort(key: string) {
    setSort((current) => {
      if (current?.key !== key) return { key, direction: "ascending" };
      if (current.direction === "ascending") return { key, direction: "descending" };
      return null;
    });
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line bg-surface-muted">
            {columns.map((column) => {
              const ariaSort =
                sort?.key === column.key ? sort.direction : undefined;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={column.sortable ? ariaSort : undefined}
                  className="px-4 py-3 font-semibold text-ink"
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column.key)}
                      aria-label={`Sort by ${column.header}${
                        sort?.key === column.key
                          ? sort.direction === "ascending"
                            ? ", currently ascending"
                            : ", currently descending"
                          : ""
                      }`}
                      className="cursor-pointer rounded underline-offset-2 hover:underline focus:outline-2 focus:outline-brand"
                    >
                      {column.header}
                      {sort?.key === column.key
                        ? sort.direction === "ascending"
                          ? " ▲"
                          : " ▼"
                        : ""}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr
              key={getId(row)}
              className="border-b border-line last:border-b-0 hover:bg-surface-muted"
            >
              {columns.map((column) => {
                const cell = column.render
                  ? column.render(row)
                  : String(row[column.key] ?? "");
                if (column.key === rowKey) {
                  return (
                    <th key={column.key} scope="row" className="px-4 py-3 font-medium text-ink">
                      {cell}
                    </th>
                  );
                }
                return (
                  <td key={column.key} className="px-4 py-3 text-ink-muted">
                    {cell}
                  </td>
                );
              })}
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-6 text-center text-ink-muted">
                No rows to show.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
