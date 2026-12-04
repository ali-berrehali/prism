import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Card } from "./Card";

const meta: Meta<typeof Card> = {
  title: "Layout/Card",
  component: Card,
  tags: ["autodocs"],
  args: {
    children: (
      <div>
        <p style={{ fontWeight: 600 }}>Grouped content</p>
        <p style={{ color: "var(--color-text-muted)" }}>
          Cards group related content on a raised surface.
        </p>
      </div>
    ),
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
