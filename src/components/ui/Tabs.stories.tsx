import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Tabs } from "./Tabs";

const meta: Meta<typeof Tabs> = {
  title: "Navigation/Tabs",
  component: Tabs,
  tags: ["autodocs"],
  args: {
    tabs: [
      { id: "tokens", label: "Tokens", content: <p>Token panel content.</p> },
      { id: "components", label: "Components", content: <p>Component panel content.</p> },
      { id: "themes", label: "Themes", content: <p>Theme panel content.</p> },
    ],
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const SecondTab: Story = { args: { defaultTab: "components" } };
