"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

/**
 * Focus-order visualisation — derives the real tab order from the
 * actual DOM, not from a hardcoded list. It queries the demo region
 * for focusable elements, drops the hidden/disabled ones, and orders
 * them the way the browser does: positive tabindex first (ascending),
 * then everything else in DOM order.
 */

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type FocusableItem = {
  order: number;
  description: string;
  tabIndex: number;
};

function describe(el: HTMLElement): string {
  const label =
    el.getAttribute("aria-label") ??
    el.textContent?.trim() ??
    el.getAttribute("placeholder") ??
    el.id ??
    "";
  const tag = el.tagName.toLowerCase();
  const type = el.getAttribute("type");
  return `${tag}${type ? `[type=${type}]` : ""}${label ? ` — "${label.slice(0, 48)}"` : ""}`;
}

export function getTabOrder(container: HTMLElement): FocusableItem[] {
  const elements = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0,
  );
  const withIndex = elements.map((el, domIndex) => ({ el, domIndex }));
  withIndex.sort((a, b) => {
    const ta = a.el.tabIndex;
    const tb = b.el.tabIndex;
    if (ta > 0 && tb > 0) return ta - tb || a.domIndex - b.domIndex;
    if (ta > 0) return -1;
    if (tb > 0) return 1;
    return a.domIndex - b.domIndex;
  });
  return withIndex.map(({ el }, i) => ({
    order: i + 1,
    description: describe(el),
    tabIndex: el.tabIndex,
  }));
}

export function FocusOrderDemo() {
  const regionRef = useRef<HTMLDivElement | null>(null);
  const [order, setOrder] = useState<FocusableItem[]>([]);

  const refresh = useCallback(() => {
    if (regionRef.current) setOrder(getTabOrder(regionRef.current));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <section aria-labelledby="focus-order-heading" className="mt-10">
      <h2 id="focus-order-heading" className="text-xl font-semibold text-ink">
        Focus order — read from the live DOM
      </h2>
      <p className="mt-2 text-sm text-ink-muted">
        Tab through the demo region below, then compare with the order
        derived from the actual elements. The list refreshes from the DOM
        on every click — it is never a hardcoded sequence.
      </p>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <Card>
          <div ref={regionRef} className="flex flex-col gap-4" data-testid="focus-order-region">
            <Input label="Workspace name" placeholder="Acme" />
            <Select
              label="Theme"
              placeholder="Choose a theme"
              options={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
                { value: "sunset", label: "Sunset" },
              ]}
            />
            <div className="flex gap-2">
              <Button variant="primary">Save changes</Button>
              <Button variant="secondary">Cancel</Button>
            </div>
            <a href="/components" className="text-sm font-medium text-ink underline">
              Browse all components
            </a>
          </div>
        </Card>
        <div>
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-base font-semibold text-ink">
              Tab order ({order.length} stops)
            </h3>
            <Button variant="secondary" size="sm" onClick={refresh}>
              Refresh from DOM
            </Button>
          </div>
          <ol className="mt-3 flex flex-col gap-1 text-sm" data-testid="focus-order-list">
            {order.map((item) => (
              <li key={item.order} className="flex gap-2 text-ink">
                <span className="w-6 shrink-0 font-mono font-semibold text-ink-muted">
                  {item.order}.
                </span>
                <span className="font-mono">{item.description}</span>
                {item.tabIndex > 0 && (
                  <span className="text-ink-muted">tabindex={item.tabIndex}</span>
                )}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
