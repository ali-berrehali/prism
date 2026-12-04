import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ToastProvider, useToast } from "./Toast";
import { Button } from "./Button";

function Demo() {
  const { toast } = useToast();
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <Button onClick={() => toast("Workspace saved.", "success")}>Success toast</Button>
      <Button variant="secondary" onClick={() => toast("New version available.", "info")}>
        Info toast
      </Button>
      <Button variant="secondary" onClick={() => toast("Your trial ends in 3 days.", "warning")}>
        Warning toast
      </Button>
      <Button variant="danger" onClick={() => toast("Could not save. Try again.", "danger")}>
        Danger toast
      </Button>
    </div>
  );
}

const meta: Meta = {
  title: "Feedback/Toast",
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <ToastProvider>
        <Story />
      </ToastProvider>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: () => <Demo />,
};
