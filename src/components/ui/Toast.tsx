"use client";

import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Button } from "./Button";

/**
 * Toast — non-modal status feedback. Toasts live in a single
 * aria-live="polite" region so screen readers announce them without
 * stealing focus; each toast has a dismiss button and auto-dismisses
 * after a few seconds. Tones map to semantic tokens only.
 */

export type ToastTone = "success" | "info" | "warning" | "danger";

export type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
};

type ToastContextValue = {
  toast: (message: string, tone?: ToastTone) => void;
  toasts: ToastItem[];
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<ToastTone, string> = {
  success: "border-success bg-success-muted text-success-text",
  info: "border-info bg-info-muted text-info-text",
  warning: "border-warning bg-warning-muted text-warning-text",
  danger: "border-danger bg-danger-muted text-danger-text",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = nextId.current++;
      setToasts((current) => [...current, { id, message, tone }]);
      window.setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ toast, toasts, dismiss }}>
      {children}
      <div
        role="region"
        aria-live="polite"
        aria-label="Notifications"
        className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role="status"
            className={`flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-sm font-medium shadow-md ${TONE_STYLES[item.tone]}`}
          >
            <span>{item.message}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => dismiss(item.id)}
              aria-label={`Dismiss notification: ${item.message}`}
            >
              ✕
            </Button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside <ToastProvider>");
  return context;
}
