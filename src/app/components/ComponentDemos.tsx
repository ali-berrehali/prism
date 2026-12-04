"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Progress } from "@/components/ui/Progress";
import { Select } from "@/components/ui/Select";
import { Table } from "@/components/ui/Table";
import { Tabs } from "@/components/ui/Tabs";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import { BadgeShowcase, ButtonPlayground } from "./Playground";

/**
 * Live demo for one component, chosen by catalogue id. The explorer
 * page renders documentation from the data provider and drops this
 * component in for the interactive part — no hardcoded page sections.
 */

type Release = { version: string; title: string; status: string };

const RELEASES: Release[] = [
  { version: "0.1.0", title: "Tokens + Button + Badge", status: "Shipped" },
  { version: "0.2.0", title: "Full component library + Storybook", status: "Phase 2" },
  { version: "0.3.0", title: "A11y checker + visual regression", status: "Phase 3" },
];

function InputDemo() {
  const [value, setValue] = useState("");
  return (
    <Input
      label="Workspace name"
      hint="Shown to every member."
      placeholder="Acme"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      error={value.length > 0 && value.length < 3 ? "At least 3 characters." : undefined}
    />
  );
}

function SelectDemo() {
  return (
    <Select
      label="Theme"
      placeholder="Choose a theme"
      defaultValue=""
      options={[
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
        { value: "sunset", label: "Sunset" },
      ]}
    />
  );
}

function TableDemo() {
  return (
    <Table
      caption="Release history"
      columns={[
        { key: "version", header: "Version", sortable: true },
        { key: "title", header: "Title", sortable: true },
        { key: "status", header: "Status" },
      ]}
      rows={RELEASES}
      rowKey="version"
      getRowId={(row) => row.version}
    />
  );
}

function ModalDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap gap-3">
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      <Modal open={open} title="Delete workspace?" onClose={() => setOpen(false)}>
        <p>This cannot be undone.</p>
        <div className="mt-4 flex gap-2">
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

function ToastDemo() {
  const { toast } = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Button onClick={() => toast("Workspace saved.", "success")}>Success toast</Button>
      <Button variant="secondary" onClick={() => toast("New version available.", "info")}>
        Info toast
      </Button>
    </div>
  );
}

function TabsDemo() {
  return (
    <Tabs
      tabs={[
        { id: "tokens", label: "Tokens", content: <p>109 tokens across 3 themes.</p> },
        { id: "components", label: "Components", content: <p>10 components, all keyboard-accessible.</p> },
        { id: "themes", label: "Themes", content: <p>Light, dark, and Sunset.</p> },
      ]}
    />
  );
}

function ProgressDemo() {
  return (
    <div className="flex flex-col gap-4">
      <Progress value={87} label="Token adoption" />
      <Progress value={100} label="Component library" />
      <Progress value={45} label="Phase 3 readiness" />
    </div>
  );
}

export function ComponentDemo({ id }: { id: string }) {
  switch (id) {
    case "button":
      return <ButtonPlayground />;
    case "badge":
      return <BadgeShowcase />;
    case "card":
      return (
        <Card>
          <p className="font-semibold">Grouped content</p>
          <p className="mt-1 text-sm text-ink-muted">
            Cards group related content on a raised surface.
          </p>
        </Card>
      );
    case "input":
      return (
        <Card>
          <InputDemo />
        </Card>
      );
    case "select":
      return (
        <Card>
          <SelectDemo />
        </Card>
      );
    case "table":
      return <TableDemo />;
    case "modal":
      return (
        <Card>
          <ModalDemo />
        </Card>
      );
    case "toast":
      return (
        <Card>
          <ToastProvider>
            <ToastDemo />
          </ToastProvider>
        </Card>
      );
    case "tabs":
      return (
        <Card>
          <TabsDemo />
        </Card>
      );
    case "progress":
      return (
        <Card>
          <ProgressDemo />
        </Card>
      );
    default:
      return null;
  }
}
