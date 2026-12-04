"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

/**
 * Button playground — live props for the system's first component.
 * Every state is reachable by keyboard; disabled state is honest.
 */
export function ButtonPlayground() {
  const [variant, setVariant] = useState<ButtonVariant>("primary");
  const [size, setSize] = useState<ButtonSize>("md");
  const [disabled, setDisabled] = useState(false);

  const variants: ButtonVariant[] = ["primary", "secondary", "ghost", "danger"];
  const sizes: ButtonSize[] = ["sm", "md", "lg"];

  return (
    <Card>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="mb-2 text-sm font-medium">Variant</p>
            <div role="group" aria-label="Button variant" className="flex gap-1 rounded-md border border-line p-1">
              {variants.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={variant === option}
                  onClick={() => setVariant(option)}
                  className={
                    variant === option
                      ? "cursor-pointer rounded bg-brand px-3 py-1 text-sm text-brand-on"
                      : "cursor-pointer rounded px-3 py-1 text-sm text-ink-muted hover:text-ink"
                  }
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Size</p>
            <div role="group" aria-label="Button size" className="flex gap-1 rounded-md border border-line p-1">
              {sizes.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={size === option}
                  onClick={() => setSize(option)}
                  className={
                    size === option
                      ? "cursor-pointer rounded bg-brand px-3 py-1 text-sm text-brand-on"
                      : "cursor-pointer rounded px-3 py-1 text-sm text-ink-muted hover:text-ink"
                  }
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={disabled}
              onChange={(event) => setDisabled(event.target.checked)}
              className="h-4 w-4 accent-[var(--color-interactive-default)]"
            />
            Disabled
          </label>
        </div>

        <div className="flex items-center gap-4 rounded-md bg-surface-muted p-6">
          <Button variant={variant} size={size} disabled={disabled}>
            Live button
          </Button>
          <span className="text-sm text-ink-muted">
            This button uses the selected props — and only token colours.
          </span>
        </div>

        <pre className="overflow-x-auto rounded-md bg-surface-raised p-4 font-mono text-sm">{`<Button variant="${variant}" size="${size}"${disabled ? " disabled" : ""}>
  Live button
</Button>`}</pre>
      </div>
    </Card>
  );
}

export function BadgeShowcase() {
  const tones = [
    { tone: "neutral", label: "Neutral" },
    { tone: "brand", label: "Brand" },
    { tone: "success", label: "Success" },
    { tone: "warning", label: "Warning" },
    { tone: "danger", label: "Danger" },
    { tone: "info", label: "Info" },
  ] as const;
  return (
    <Card>
      <div className="flex flex-wrap gap-2">
        {tones.map(({ tone, label }) => (
          <Badge key={tone} tone={tone}>
            {label}
          </Badge>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-muted">
        Badge tones map to semantic tokens — the same tone reads correctly in
        light, dark, and Sunset themes.
      </p>
    </Card>
  );
}
