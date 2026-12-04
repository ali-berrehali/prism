"use client";

import { useState } from "react";

/** Copies a token value to the clipboard and confirms briefly. */
export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy value ${value}`}
      className="cursor-pointer rounded border border-line bg-surface px-2 py-0.5 font-mono text-xs text-ink-muted hover:text-ink"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
