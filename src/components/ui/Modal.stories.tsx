import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Modal } from "./Modal";
import { Button } from "./Button";

const meta: Meta<typeof Modal> = {
  title: "Feedback/Modal",
  component: Modal,
  tags: ["autodocs"],
  argTypes: { open: { control: "boolean" } },
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
  args: { open: true, title: "Delete workspace?", onClose: () => {} },
  render: (args) => (
    <Modal {...args}>
      <p>This cannot be undone. The workspace and its tokens will be gone for good.</p>
    </Modal>
  ),
};

export const Interactive: Story = {
  render: () => <InteractiveModalStory />,
};

function InteractiveModalStory() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      <Modal open={open} title="Delete workspace?" onClose={() => setOpen(false)}>
        <p>This cannot be undone.</p>
        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <Button variant="danger" onClick={() => setOpen(false)}>
            Delete
          </Button>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      </Modal>
    </div>
  );
}
