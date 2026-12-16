"use client";

import { useEffect } from "react";
import { LogoMark } from "@/components/dashboard/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="flex min-h-[70vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-[28px] bg-surface p-8 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)]">
        <LogoMark size={40} />
        <h1 className="mt-6 text-[28px] leading-tight font-semibold tracking-[-0.02em]">Something went wrong.</h1>
        <p className="mt-2 text-[15px] text-ink-secondary">
          This page hit an error. Your monitoring keeps running in the background. Try again, and if it keeps happening, let us know{error.digest ? <> and quote <code className="font-mono text-[13px]">{error.digest}</code></> : null}.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button onClick={reset} className="rounded-full bg-forest px-5 py-2.5 text-[14px] font-medium text-white hover:bg-forest-deep">Try again</button>
          <a href="/dashboard" className="rounded-full border border-border-hairline px-5 py-2.5 text-[14px] font-medium hover:bg-subtle">Dashboard</a>
        </div>
      </div>
    </main>
  );
}
