"use client";

import { useSyncExternalStore } from "react";

const THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "sunset", label: "Sunset" },
] as const;

type ThemeId = (typeof THEMES)[number]["id"];

const THEME_EVENT = "ds-theme-change";

/** Read the current theme from the <html> attribute (the source of truth). */
function readTheme(): ThemeId {
  if (typeof document === "undefined") return "light";
  const current = document.documentElement.getAttribute("data-theme") ?? "light";
  return THEMES.some((t) => t.id === current) ? (current as ThemeId) : "light";
}

/** Subscribe to theme changes (same-tab applies + other-tab storage sync). */
function subscribeTheme(onChange: () => void): () => void {
  window.addEventListener(THEME_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Theme switcher. Applies the theme by setting data-theme on <html>,
 * which swaps the semantic token variables emitted by the token
 * compiler — the whole product re-skins without reloading. The toggle
 * reads the theme as external store state, so it always reflects the
 * saved theme without a render effect.
 */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light");

  function apply(next: ThemeId) {
    document.documentElement.setAttribute("data-theme", next);
    // A built-in theme replaces any marketplace theme: remove its
    // style layer and its stored record.
    document.getElementById("marketplace-theme")?.remove();
    try {
      localStorage.setItem("ds-theme", next);
      localStorage.removeItem("ds-marketplace-theme");
    } catch {
      // Private mode: theme still applies for this session.
    }
    window.dispatchEvent(new Event(THEME_EVENT));
    window.dispatchEvent(new Event("ds-marketplace-change"));
  }

  return (
    <div
      role="group"
      aria-label="Colour theme"
      className="inline-flex rounded-md border border-line bg-surface-raised p-1"
    >
      {THEMES.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={theme === option.id}
          onClick={() => apply(option.id)}
          className={
            theme === option.id
              ? "rounded bg-brand px-3 py-1 text-sm font-medium text-brand-on"
              : "rounded px-3 py-1 text-sm font-medium text-ink-muted hover:text-ink"
          }
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
