"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";

/**
 * Keyboard demos — the interactive half of the checker page, driven by
 * the same components the automated Playwright spec
 * (tests/keyboard-a11y.spec.ts) exercises in a real browser: the Modal
 * focus trap and Tabs arrow/Home/End navigation.
 */
export function KeyboardDemos() {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <section aria-labelledby="keyboard-heading" className="mt-10">
      <h2 id="keyboard-heading" className="text-xl font-semibold text-ink">
        Keyboard — try the trap and the roving tabindex
      </h2>
      <p className="mt-2 text-sm text-ink-muted">
        Open the dialog and press Tab: focus cycles inside it and never
        escapes to the page. Shift+Tab reverses, Escape closes and returns
        focus to the button that opened it. In the tab list, Arrow keys
        move between tabs and Home/End jump to the ends.
      </p>

      <div className="mt-4 flex flex-col gap-8">
        <div>
          <h3 className="text-base font-semibold text-ink">Modal focus trap</h3>
          <div className="mt-2">
            <Button onClick={() => setModalOpen(true)} data-testid="trap-demo-open">
              Open the trap demo
            </Button>
          </div>
          <Modal open={modalOpen} title="Keyboard trap demo" onClose={() => setModalOpen(false)}>
            <p>Tab through this dialog — focus stays inside until you close it.</p>
            <div className="mt-4 flex flex-col gap-3">
              <Input label="Your name" placeholder="Ada Lovelace" />
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => setModalOpen(false)}>
                  Confirm
                </Button>
                <Button variant="secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          </Modal>
        </div>

        <div data-testid="keyboard-tabs">
          <h3 className="text-base font-semibold text-ink">Tabs keyboard navigation</h3>
          <div className="mt-2">
            <Tabs
              tabs={[
                { id: "tokens", label: "Tokens", content: <p className="py-3 text-sm text-ink-muted">Tokens tab.</p> },
                { id: "themes", label: "Themes", content: <p className="py-3 text-sm text-ink-muted">Themes tab.</p> },
                { id: "components", label: "Components", content: <p className="py-3 text-sm text-ink-muted">Components tab.</p> },
              ]}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
