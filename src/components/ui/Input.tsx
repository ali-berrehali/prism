import type { InputHTMLAttributes } from "react";
import { useId } from "react";

/**
 * Input — a labelled text field. The label is always visible (never
 * placeholder-only), the error is announced via aria-describedby, and
 * invalid state is exposed with aria-invalid. All colours come from
 * semantic tokens.
 */

const SIZES = {
  sm: "h-8 px-2.5 text-sm",
  md: "h-10 px-3 text-base",
  lg: "h-12 px-4 text-lg",
} as const;

export type InputSize = keyof typeof SIZES;

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label: string;
  hint?: string;
  error?: string;
  size?: InputSize;
};

export function Input({
  label,
  hint,
  error,
  size = "md",
  id,
  className = "",
  ...props
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? `input-${autoId}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`w-full rounded-md border bg-surface text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-brand ${
          error ? "border-danger" : "border-line-strong"
        } ${SIZES[size]} ${className}`}
        {...props}
      />
      {hint && !error && (
        <p id={hintId} className="text-sm text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
