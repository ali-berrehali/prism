import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { Shell } from "@/components/Shell";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Prism — Design system as a product",
  description:
    "A design system shipped as a living product: design tokens, components, themes, and a demo product — built from scratch in Next.js.",
};

/**
 * Runs before first paint so the saved theme applies without a flash.
 * Reads localStorage, falls back to the OS preference, defaults to light.
 * A persisted marketplace theme (saved only by an explicit Apply click)
 * is restored as a <style> layer on top of the base theme.
 */
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("ds-theme");if(!t){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.setAttribute("data-theme",t);var m=localStorage.getItem("ds-marketplace-theme");if(m){var p=JSON.parse(m);var css=":root{";for(var k in p.variables){css+=k+":"+p.variables[k]+";";}css+="}";var s=document.createElement("style");s.id="marketplace-theme";s.textContent=css;document.head.appendChild(s);}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        <Script id="theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
