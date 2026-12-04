import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Table } from "./Table";

type Release = { version: string; title: string; status: string };

const COLUMNS = [
  { key: "version", header: "Version", sortable: true },
  { key: "title", header: "Title", sortable: true },
  { key: "status", header: "Status" },
];

const ROWS: Release[] = [
  { version: "0.1.0", title: "Tokens + Button + Badge", status: "Shipped" },
  { version: "0.2.0", title: "Full component library + Storybook", status: "Phase 2" },
  { version: "0.3.0", title: "A11y checker + visual regression", status: "Phase 3" },
];

const meta: Meta<typeof Table<Release>> = {
  title: "Data display/Table",
  component: Table,
  tags: ["autodocs"],
  args: {
    caption: "Release history",
    columns: COLUMNS,
    rows: ROWS,
    rowKey: "version",
    getRowId: (row: Release) => row.version,
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { rows: [] } };
