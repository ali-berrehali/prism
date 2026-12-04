import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Select } from "./Select";

const OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "sunset", label: "Sunset" },
];

const meta: Meta<typeof Select> = {
  title: "Form/Select",
  component: Select,
  tags: ["autodocs"],
  args: {
    label: "Theme",
    placeholder: "Choose a theme",
    options: OPTIONS,
    defaultValue: "",
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithHint: Story = { args: { hint: "Applies to the whole product." } };
export const WithError: Story = { args: { error: "Pick a theme first." } };
export const Preselected: Story = { args: { defaultValue: "dark" } };
