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
import { useToast } from "@/components/ui/Toast";

/**
 * Pulseboard's interactive section — built only from system components:
 * Tabs switch between a sortable release Table and a Settings form
 * (Input + Select); saving fires a Toast; the danger action asks for
 * confirmation in a Modal first.
 */

type Release = { version: string; title: string; status: string };

const RELEASES: Release[] = [
  { version: "0.1.0", title: "Tokens + Button + Badge", status: "Shipped" },
  { version: "0.2.0", title: "Full component library + Storybook", status: "Shipped" },
  { version: "0.3.0", title: "Analytics + marketplace + checkout", status: "Phase 4" },
];

export function DemoInteractive({
  tokenAdoption,
  componentsUsed,
  averageCoverage,
}: {
  tokenAdoption: number;
  componentsUsed: number;
  averageCoverage: number;
}) {
  const { toast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [workspace, setWorkspace] = useState("Pulseboard");

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="progress-heading" className="flex flex-col gap-4">
        <h2 id="progress-heading" className="text-xl font-semibold">
          Adoption progress
        </h2>
        <Card>
          <div className="flex flex-col gap-4">
            <Progress value={tokenAdoption} label="Token adoption" />
            <Progress value={componentsUsed} label="Components in use" />
            <Progress value={averageCoverage} label="Average theme coverage" />
          </div>
        </Card>
      </section>

      <section aria-labelledby="manage-heading" className="flex flex-col gap-4">
        <h2 id="manage-heading" className="text-xl font-semibold">
          Manage releases
        </h2>
        <Card>
          <Tabs
            tabs={[
              {
                id: "releases",
                label: "Releases",
                content: (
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
                ),
              },
              {
                id: "settings",
                label: "Settings",
                content: (
                  <div className="flex max-w-md flex-col gap-4">
                    <Input
                      label="Workspace name"
                      value={workspace}
                      onChange={(event) => setWorkspace(event.target.value)}
                    />
                    <Select
                      label="Default theme"
                      defaultValue="light"
                      options={[
                        { value: "light", label: "Light" },
                        { value: "dark", label: "Dark" },
                        { value: "sunset", label: "Sunset" },
                      ]}
                    />
                    <div>
                      <Button onClick={() => toast("Settings saved.", "success")}>
                        Save settings
                      </Button>
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </Card>
      </section>

      <section aria-labelledby="actions-heading" className="flex flex-col gap-4">
        <h2 id="actions-heading" className="text-xl font-semibold">
          Actions
        </h2>
        <Card>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => toast("Release 0.3.0 shipped.", "success")}>
              Ship 0.3.0
            </Button>
            <Button variant="secondary" onClick={() => toast("Token Studio is on the Tokens page.", "info")}>
              Open Token Studio
            </Button>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              Delete system
            </Button>
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            The danger button opens a confirmation dialog — destructive
            actions always need a confirmation step, never a single click.
          </p>
        </Card>
        <Modal open={confirmOpen} title="Delete system?" onClose={() => setConfirmOpen(false)}>
          <p>This cannot be undone. All tokens, components, and themes will be gone.</p>
          <div className="mt-4 flex gap-2">
            <Button
              variant="danger"
              onClick={() => {
                setConfirmOpen(false);
                toast("Nothing was deleted — this is a demo.", "info");
              }}
            >
              Delete anyway
            </Button>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
          </div>
        </Modal>
      </section>
    </div>
  );
}
