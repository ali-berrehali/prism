"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/tokens", label: "Tokens" },
  { href: "/components", label: "Components" },
  { href: "/themes", label: "Themes" },
  { href: "/analytics", label: "Analytics" },
  { href: "/marketplace", label: "Marketplace" },
  { href: "/accessibility", label: "Accessibility" },
  { href: "/demo", label: "Demo product" },
  { href: "/checkout", label: "Checkout demo" },
  { href: "/settings", label: "Settings" },
] as const;

/**
 * App shell: sidebar navigation with the text wordmark, theme switcher,
 * and the routed page content. The wordmark is PRISM (real text in
 * Press Start 2P, one colour per letter).
 */
export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-surface focus:px-4 focus:py-2 focus:text-ink"
      >
        Skip to content
      </a>
      <aside className="flex w-64 shrink-0 flex-col gap-8 border-r border-line bg-surface-muted px-5 py-6">
        <Link href="/" aria-label="PRISM — Design System home">
          <Wordmark name="PRISM" className="text-lg tracking-tight" />
        </Link>
        <nav aria-label="Primary">
          <ul className="flex flex-col gap-1">
            {NAV.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={
                      active
                        ? "block rounded-md bg-brand px-3 py-2 text-sm font-medium text-brand-on"
                        : "block rounded-md px-3 py-2 text-sm font-medium text-ink-muted hover:bg-surface-raised hover:text-ink"
                    }
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <p className="text-xs text-ink-muted">
            Prism 0.3.0 — 10 components, 109 tokens, 5 themes.
          </p>
          <ThemeToggle />
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1 px-8 py-8">
        {children}
      </main>
    </div>
  );
}
