"use client";

import type { ReactNode } from "react";
import { useRef, useState } from "react";

/**
 * Tabs — roving-tabindex tab list. Arrow keys move between tabs
 * (Left/Right, Home/End), activation is automatic on focus, and each
 * tab is wired to its panel with aria-controls / aria-labelledby.
 * Panels are rendered only for the selected tab.
 */

export type TabItem = {
  id: string;
  label: string;
  content: ReactNode;
};

export function Tabs({ tabs, defaultTab }: { tabs: TabItem[]; defaultTab?: string }) {
  const [selected, setSelected] = useState(defaultTab ?? tabs[0]?.id ?? "");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectedIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === selected),
  );

  function focusTab(index: number) {
    const count = tabs.length;
    const next = ((index % count) + count) % count;
    setSelected(tabs[next].id);
    tabRefs.current[next]?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent, index: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusTab(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusTab(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusTab(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusTab(tabs.length - 1);
    }
  }

  const active = tabs[selectedIndex];

  return (
    <div>
      <div role="tablist" aria-label="Content sections" className="flex gap-1 border-b border-line">
        {tabs.map((tab, index) => {
          const isSelected = tab.id === active?.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={isSelected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setSelected(tab.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`cursor-pointer rounded-t-md px-4 py-2 text-sm font-medium ${
                isSelected
                  ? "border-b-2 border-brand text-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {active && (
        <div
          role="tabpanel"
          id={`panel-${active.id}`}
          aria-labelledby={`tab-${active.id}`}
          tabIndex={0}
          className="py-4 text-ink-muted"
        >
          {active.content}
        </div>
      )}
    </div>
  );
}
