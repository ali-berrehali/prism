"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  MARKETPLACE_EVENT,
  MARKETPLACE_STORAGE_KEY,
  parseStoredTheme,
  type StoredMarketplaceTheme,
} from "@/lib/marketplace";

/**
 * Installed-theme export — reads the explicitly applied marketplace
 * theme from localStorage and offers it as a JSON download of its
 * resolved CSS variables. A theme the user never applied is never
 * offered here.
 */
export function InstalledThemeExport() {
  // Lazy initial state reads the persisted theme once; the effect
  // below only subscribes to later changes (no setState in effect).
  const [installed, setInstalled] = useState<StoredMarketplaceTheme | null>(
    () =>
      typeof window === "undefined"
        ? null
        : parseStoredTheme(localStorage.getItem(MARKETPLACE_STORAGE_KEY)),
  );

  const refresh = useCallback(() => {
    setInstalled(
      parseStoredTheme(localStorage.getItem(MARKETPLACE_STORAGE_KEY)),
    );
  }, []);

  useEffect(() => {
    window.addEventListener(MARKETPLACE_EVENT, refresh);
    window.addEventListener("ds-theme-change", refresh);
    return () => {
      window.removeEventListener(MARKETPLACE_EVENT, refresh);
      window.removeEventListener("ds-theme-change", refresh);
    };
  }, [refresh]);

  function download(): void {
    if (!installed) return;
    const blob = new Blob(
      [JSON.stringify({ id: installed.id, name: installed.name, variables: installed.variables }, null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${installed.id}-theme.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!installed) {
    return (
      <Card>
        <p className="text-sm text-ink-muted">
          No marketplace theme is installed. Visit the{" "}
          <a href="/marketplace" className="font-medium text-brand underline">
            marketplace
          </a>{" "}
          to preview and apply one — it will appear here for export.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex flex-col gap-3">
        <p className="text-sm">
          Installed marketplace theme: <strong>{installed.name}</strong> (
          {Object.keys(installed.variables).length} resolved variables).
        </p>
        <div>
          <Button onClick={download}>
            Download {installed.name} as JSON
          </Button>
        </div>
      </div>
    </Card>
  );
}
