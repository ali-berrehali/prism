import type { ReactNode } from "react";

/** Badge — a small status pill. Tones map to semantic tokens only. */

const TONES = {
  neutral: "bg-surface-raised text-ink-muted",
  brand: "bg-brand text-brand-on",
  success: "bg-success-muted text-success-text",
  warning: "bg-warning-muted text-warning-text",
  danger: "bg-danger-muted text-danger-text",
  info: "bg-info-muted text-info-text",
} as const;

export type BadgeTone = keyof typeof TONES;

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
