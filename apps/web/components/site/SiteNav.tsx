"use client";

import { useEffect, useState } from "react";
import { LogoMark } from "@/components/dashboard/ui";

/**
 * Full-width marketing header. `tone="dark"` starts transparent with white text
 * over a forest hero and turns into a light frosted bar once the page scrolls.
 */
export function SiteNav({ tone = "light" }: { tone?: "light" | "dark" }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const onDark = tone === "dark" && !scrolled;
  const bar = scrolled
    ? "bg-canvas/85 shadow-[0_1px_0_var(--color-border-hairline)] backdrop-blur-md"
    : tone === "dark"
      ? "bg-transparent"
      : "bg-transparent";
  const link = onDark
    ? "text-white/80 hover:text-white"
    : "text-ink-secondary hover:text-ink-primary";

  return (
    <header className={`sticky top-0 z-50 transition-colors duration-300 ${tone === "dark" ? "-mb-[72px]" : ""} ${bar}`}>
      <nav className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between px-5 sm:px-8">
        <a href="/" className={`flex items-center gap-2.5 text-[18px] font-semibold tracking-tight ${onDark ? "text-white" : "text-ink-primary"}`}>
          <LogoMark size={38} />
          <span>SignalGuard</span>
        </a>
        <div className="flex items-center gap-1 text-[15px] font-medium sm:gap-6">
          <a href="/#how-it-works" className={`hidden md:inline ${link}`}>How it works</a>
          <a href="/tools" className={`hidden sm:inline ${link}`}>Free tools</a>
          <a href="/#pricing" className={`hidden sm:inline ${link}`}>Pricing</a>
          <a href="/help" className={`hidden md:inline ${link}`}>Help</a>
          <a
            href="/dashboard"
            className={`rounded-full px-5 py-2.5 transition-colors ${onDark ? "bg-white text-forest hover:bg-sage-soft" : "bg-forest text-white hover:bg-forest-deep"}`}
          >
            Sign in
          </a>
        </div>
      </nav>
    </header>
  );
}
