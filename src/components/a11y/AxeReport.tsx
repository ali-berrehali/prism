"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Progress } from "@/components/ui/Progress";
import { Select } from "@/components/ui/Select";
import { Table } from "@/components/ui/Table";
import { Tabs } from "@/components/ui/Tabs";
import { ToastProvider, useToast } from "@/components/ui/Toast";

/**
 * Live axe report — renders every library component in the page and
 * runs axe-core against each one's real DOM in the browser (layout
 * included, so colour-contrast is checked for real here, unlike the
 * jsdom runs in the Vitest suites). Nothing is hardcoded: the counts
 * below are what axe actually returned on this render.
 */

const COMPONENTS = [
  "Button",
  "Badge",
  "Card",
  "Input",
  "Select",
  "Table",
  "Modal",
  "Toast",
  "Tabs",
  "Progress",
] as const;

type ComponentName = (typeof COMPONENTS)[number];

type ScanState = {
  status: "pending" | "running" | "done";
  violations: string[];
};

/**
 * axe-core is loaded on demand, only when a scan actually runs.
 * A static import would put its ~660 KB bundle into the route's
 * JavaScript, and Next prefetches linked routes — so every page
 * would download and parse axe-core without ever using it.
 */
async function loadAxe() {
  return (await import("axe-core")).default;
}

const INITIAL = Object.fromEntries(
  COMPONENTS.map((name) => [name, { status: "pending", violations: [] } as ScanState]),
) as Record<ComponentName, ScanState>;

const TABLE_ROWS = [
  { version: "0.3.0", date: "4 Dec 2026", changes: "Token fixes, a11y checker" },
  { version: "0.2.0", date: "3 Dec 2026", changes: "First public release" },
];

/** Fires one toast whenever fireSignal changes (mount counts as the first run). */
function ToastTrigger({ fireSignal }: { fireSignal: number }) {
  const { toast } = useToast();
  useEffect(() => {
    toast("Workspace saved.", "success");
  }, [fireSignal, toast]);
  return (
    <Button onClick={() => toast("Workspace saved.", "success")}>
      Show a toast
    </Button>
  );
}

export function AxeReport() {
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [results, setResults] = useState(INITIAL);
  const [modalOpen, setModalOpen] = useState(false);
  const [toastArmed, setToastArmed] = useState(false);
  const [toastRun, setToastRun] = useState(0);
  const scanning = useRef(false);

  async function scanOne(name: ComponentName) {
    const el = reportRef.current?.querySelector<HTMLElement>(
      `[data-component="${name}"]`,
    );
    if (!el) return;
    setResults((current) => ({ ...current, [name]: { status: "running", violations: [] } }));
    try {
      const axe = await loadAxe();
      // A scan must never hang the report: time out loudly instead.
      const timeout = new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error("axe scan timed out")), 15_000),
      );
      const report = await Promise.race([axe.run(el, {}), timeout]);
      const violations = report.violations.map(
        (v) => `${v.id} (${v.nodes.length} node${v.nodes.length === 1 ? "" : "s"})`,
      );
      setResults((current) => ({ ...current, [name]: { status: "done", violations } }));
    } catch (error) {
      const detail = error instanceof Error ? error.message : "axe scan failed";
      setResults((current) => ({
        ...current,
        [name]: { status: "done", violations: [`scan-error: ${detail}`] },
      }));
    }
  }

  const runAll = async () => {
    if (scanning.current) return;
    scanning.current = true;
    setResults(INITIAL);
    setToastArmed(false);
    for (const name of COMPONENTS) {
      if (name === "Modal" || name === "Toast") continue;
      await scanOne(name);
    }
    // Modal only exists in the DOM while open: open it, scan it, close
    // it. The toast is armed only after the modal scan finishes, so the
    // two axe runs never overlap (axe-core runs are not safely
    // re-entrant on overlapping DOM).
    setModalOpen(true);
    scanning.current = false;
  };

  useEffect(() => {
    void runAll();
    // Run once on mount; the button re-runs on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scan the modal once it has opened, then close it again. The toast
  // is armed from the same callback, after the modal scan finishes, so
  // the two axe runs never overlap (axe-core runs are not safely
  // re-entrant on overlapping DOM).
  useEffect(() => {
    if (!modalOpen) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        await scanOne("Modal");
        if (cancelled) return;
        setModalOpen(false);
        setToastRun((run) => run + 1);
        setToastArmed(true);
      })();
    }, 100);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [modalOpen]);

  // Scan the toast once it is visible (it auto-dismisses after 5s).
  useEffect(() => {
    if (!toastArmed) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        await scanOne("Toast");
        if (!cancelled) setToastArmed(false);
      })();
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [toastArmed]);

  const totalViolations = COMPONENTS.reduce(
    (sum, name) => sum + results[name].violations.length,
    0,
  );
  const doneCount = COMPONENTS.filter((name) => results[name].status === "done").length;

  return (
    <section aria-labelledby="axe-report-heading" className="mt-10">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="axe-report-heading" className="text-xl font-semibold text-ink">
          Live axe report — every component, in this browser
        </h2>
        <Button variant="secondary" size="sm" onClick={() => void runAll()}>
          Re-run scan
        </Button>
      </div>
      <p className="mt-2 text-sm text-ink-muted">
        {doneCount === COMPONENTS.length
          ? `${totalViolations} violation${totalViolations === 1 ? "" : "s"} across ${COMPONENTS.length} components.`
          : `Scanning… ${doneCount} of ${COMPONENTS.length} components done.`}{" "}
        Each component below is rendered live and scanned with axe-core in
        this browser, colour-contrast included.
      </p>

      <table className="mt-4 w-full border-collapse text-left text-sm">
        <caption className="sr-only">axe violations per component</caption>
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="px-2 py-2 font-semibold text-ink">Component</th>
            <th scope="col" className="px-2 py-2 font-semibold text-ink">Violations</th>
            <th scope="col" className="px-2 py-2 font-semibold text-ink">Detail</th>
          </tr>
        </thead>
        <tbody>
          {COMPONENTS.map((name) => (
            <tr key={name} className="border-b border-line">
              <td className="px-2 py-2 font-medium text-ink">{name}</td>
              <td className="px-2 py-2 text-ink">
                {results[name].status === "done" ? (
                  <Badge tone={results[name].violations.length === 0 ? "success" : "danger"}>
                    {results[name].violations.length === 0
                      ? "0 — clean"
                      : `${results[name].violations.length} violation${results[name].violations.length === 1 ? "" : "s"}`}
                  </Badge>
                ) : (
                  <span className="text-ink-muted">{results[name].status}…</span>
                )}
              </td>
              <td className="px-2 py-2 text-ink-muted">
                {results[name].violations.join("; ") || "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div ref={reportRef} className="mt-8 flex flex-col gap-8">
        <div data-component="Button">
          <h3 className="text-base font-semibold text-ink">Button</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="primary">Save changes</Button>
            <Button variant="secondary">Cancel</Button>
            <Button variant="ghost">Learn more</Button>
            <Button variant="danger">Delete</Button>
            <Button disabled>Disabled</Button>
          </div>
        </div>

        <div data-component="Badge">
          <h3 className="text-base font-semibold text-ink">Badge</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone="neutral">Neutral</Badge>
            <Badge tone="brand">Brand</Badge>
            <Badge tone="success">Shipped</Badge>
            <Badge tone="warning">Pending</Badge>
            <Badge tone="danger">Failed</Badge>
            <Badge tone="info">Draft</Badge>
          </div>
        </div>

        <div data-component="Card">
          <h3 className="text-base font-semibold text-ink">Card</h3>
          <Card>
            <p className="font-semibold text-ink">Workspace</p>
            <p className="mt-1 text-sm text-ink-muted">
              A grouped surface with a heading and secondary text.
            </p>
          </Card>
        </div>

        <div data-component="Input">
          <h3 className="text-base font-semibold text-ink">Input</h3>
          <div className="flex flex-col gap-4">
            <Input label="Workspace name" hint="Shown to every member." placeholder="Acme" />
            <Input label="Email" error="Enter a valid email address." defaultValue="not-an-email" />
          </div>
        </div>

        <div data-component="Select">
          <h3 className="text-base font-semibold text-ink">Select</h3>
          <Select
            label="Theme"
            placeholder="Choose a theme"
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "sunset", label: "Sunset" },
            ]}
          />
        </div>

        <div data-component="Table">
          <h3 className="text-base font-semibold text-ink">Table</h3>
          <Table
            caption="Release history"
            columns={[
              { key: "version", header: "Version", sortable: true },
              { key: "date", header: "Date" },
              { key: "changes", header: "Changes" },
            ]}
            rows={TABLE_ROWS}
            rowKey="version"
            getRowId={(row) => row.version}
          />
        </div>

        <div data-component="Modal">
          <h3 className="text-base font-semibold text-ink">Modal</h3>
          <p className="mt-1 text-sm text-ink-muted">
            Scanned while open, then closed automatically. Open it yourself
            in the keyboard demo below.
          </p>
          <Modal open={modalOpen} title="Delete workspace?" onClose={() => setModalOpen(false)}>
            <p>This cannot be undone.</p>
            <div className="mt-4 flex gap-2">
              <Button variant="danger" onClick={() => setModalOpen(false)}>
                Delete
              </Button>
              <Button variant="secondary" onClick={() => setModalOpen(false)}>
                Keep it
              </Button>
            </div>
          </Modal>
        </div>

        <div data-component="Toast">
          <h3 className="text-base font-semibold text-ink">Toast</h3>
          <p className="mt-1 text-sm text-ink-muted">
            A toast is shown on load (and from the button) and scanned while
            visible.
          </p>
          <div className="mt-2">
            <ToastProvider>
              <ToastTrigger fireSignal={toastRun} />
            </ToastProvider>
          </div>
        </div>

        <div data-component="Tabs">
          <h3 className="text-base font-semibold text-ink">Tabs</h3>
          <Tabs
            tabs={[
              { id: "tokens", label: "Tokens", content: <p className="py-3 text-sm text-ink-muted">Token content.</p> },
              { id: "themes", label: "Themes", content: <p className="py-3 text-sm text-ink-muted">Theme content.</p> },
              { id: "components", label: "Components", content: <p className="py-3 text-sm text-ink-muted">Component content.</p> },
            ]}
          />
        </div>

        <div data-component="Progress">
          <h3 className="text-base font-semibold text-ink">Progress</h3>
          <Progress value={68} label="Token adoption" />
        </div>
      </div>
    </section>
  );
}
