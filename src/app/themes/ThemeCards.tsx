"use client";

import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";

/**
 * Theme cards — click a card to apply that theme live. The switch is
 * one attribute change (data-theme on <html>); every component
 * re-skins because all of them read semantic token variables.
 */

const THEMES = [
  {
    id: "light",
    name: "Light",
    description: "Default theme. White surfaces, violet interactive colour.",
    swatches: ["#ffffff", "#f1f5f9", "#7c3aed", "#0f172a"],
  },
  {
    id: "dark",
    name: "Dark",
    description: "Dark surfaces, lifted violet for contrast on dark.",
    swatches: ["#0f172a", "#1e293b", "#c4b5fd", "#f8fafc"],
  },
  {
    id: "sunset",
    name: "Sunset",
    description:
      "Custom brand theme. Warm surfaces, rose interactive colour — zero component changes.",
    swatches: ["#fff7ed", "#ffedd5", "#e11d48", "#431407"],
  },
] as const;

type ThemeId = (typeof THEMES)[number]["id"];

export function ThemeCards() {
  function apply(theme: ThemeId) {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("ds-theme", theme);
    } catch {
      // Private mode: theme still applies for this session.
    }
  }

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {THEMES.map((theme) => (
        <Card key={theme.id}>
          <div className="flex flex-col gap-3">
            <div className="flex gap-1" aria-hidden="true">
              {theme.swatches.map((color) => (
                <span
                  key={color}
                  className="h-8 flex-1 rounded border border-line"
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
            <p className="font-semibold">{theme.name}</p>
            <p className="text-sm text-ink-muted">{theme.description}</p>
            <div>
              <Badge tone={theme.id === "sunset" ? "warning" : "brand"}>
                {theme.id === "light"
                  ? "Default"
                  : theme.id === "dark"
                    ? "Dark override"
                    : "Custom brand"}
              </Badge>
            </div>
            <button
              type="button"
              onClick={() => apply(theme.id)}
              className="cursor-pointer rounded-md bg-brand px-3 py-2 text-sm font-medium text-brand-on hover:bg-brand-hover"
            >
              Apply {theme.name}
            </button>
          </div>
        </Card>
      ))}
    </div>
  );
}
