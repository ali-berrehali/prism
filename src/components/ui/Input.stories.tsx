import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Input } from "./Input";

const meta: Meta<typeof Input> = {
  title: "Form/Input",
  component: Input,
  tags: ["autodocs"],
  argTypes: {
    size: { control: "select", options: ["sm", "md", "lg"] },
  },
  args: {
    label: "Workspace name",
    placeholder: "Acme",
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithHint: Story = { args: { hint: "Shown to every member." } };
export const WithError: Story = { args: { error: "Enter a valid email address." } };
export const Disabled: Story = { args: { disabled: true } };
export const Large: Story = { args: { size: "lg" } };
