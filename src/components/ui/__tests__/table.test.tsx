import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Table } from "../Table";
import { expectNoAxeViolations } from "@/test/axe";

type Release = { version: string; title: string; status: string };

const COLUMNS = [
  { key: "version", header: "Version", sortable: true },
  { key: "title", header: "Title", sortable: true },
  { key: "status", header: "Status" },
];

const ROWS: Release[] = [
  { version: "0.2.0", title: "Full library", status: "Phase 2" },
  { version: "0.1.0", title: "Tokens", status: "Shipped" },
  { version: "0.3.0", title: "A11y checker", status: "Phase 3" },
];

function renderTable(rows: Release[] = ROWS) {
  return render(
    <Table
      caption="Release history"
      columns={COLUMNS}
      rows={rows}
      rowKey="version"
      getRowId={(row) => row.version}
    />,
  );
}

function rowVersions() {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("th")?.textContent);
}

describe("Table", () => {
  it("renders a caption, column headers, and row headers", () => {
    renderTable();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Version" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "0.2.0" })).toBeInTheDocument();
  });

  it("sorts ascending then descending on header button click, with aria-sort", async () => {
    const user = userEvent.setup();
    renderTable();
    const sortButton = screen.getByRole("button", { name: /Sort by Version/ });
    await user.click(sortButton);
    expect(rowVersions()).toEqual(["0.1.0", "0.2.0", "0.3.0"]);
    expect(screen.getByRole("columnheader", { name: /Version/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    await user.click(sortButton);
    expect(rowVersions()).toEqual(["0.3.0", "0.2.0", "0.1.0"]);
    await user.click(sortButton);
    expect(rowVersions()).toEqual(["0.2.0", "0.1.0", "0.3.0"]);
  });

  it("shows an empty state when there are no rows", () => {
    renderTable([]);
    expect(screen.getByText("No rows to show.")).toBeInTheDocument();
  });

  it("supports a custom cell renderer", () => {
    render(
      <Table
        caption="Releases"
        columns={[
          { key: "version", header: "Version" },
          {
            key: "status",
            header: "Status",
            render: (row: Release) => <strong>{row.status}</strong>,
          },
        ]}
        rows={ROWS}
        getRowId={(row) => row.version}
      />,
    );
    expect(screen.getByText("Shipped").tagName).toBe("STRONG");
  });

  it("has no axe violations", async () => {
    const { container } = renderTable();
    await expectNoAxeViolations(container);
  });
});
