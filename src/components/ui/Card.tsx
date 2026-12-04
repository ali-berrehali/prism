import type { ReactNode } from "react";

/** Card — a bordered surface container. All values come from tokens. */
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-line bg-surface p-5 shadow-sm ${className}`}
    >
      {children}
    </section>
  );
}
