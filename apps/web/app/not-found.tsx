import type { Metadata } from "next";
import { HeroShapes, LogoMark } from "@/components/dashboard/ui";

export const metadata: Metadata = { title: "Page not found — SignalGuard", robots: { index: false } };

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="relative w-full max-w-xl overflow-hidden rounded-[32px] bg-forest px-8 py-12 text-white shadow-[0_24px_60px_-30px_rgb(0_0_0/0.35)]">
        <HeroShapes className="absolute -top-8 -right-10 hidden h-[200px] w-[260px] opacity-90 sm:block" />
        <div className="relative">
          <LogoMark size={44} />
          <p className="mt-8 text-[14px] font-semibold tracking-wide text-white/75 uppercase">404</p>
          <h1 className="mt-2 text-[36px] leading-[1.1] font-semibold tracking-[-0.02em]">This page doesn't exist.</h1>
          <p className="mt-3 max-w-sm text-[15px] text-white/85">
            The link may be old, or a shared audit report may have expired (free reports last 7 days).
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/" className="inline-flex items-center rounded-full bg-white px-5 py-2.5 text-[14px] font-medium text-ink-primary">Run a free audit</a>
            <a href="/dashboard" className="inline-flex items-center rounded-full border border-white/40 px-5 py-2.5 text-[14px] font-medium text-white hover:bg-white/10">Go to dashboard</a>
          </div>
        </div>
      </div>
    </main>
  );
}
