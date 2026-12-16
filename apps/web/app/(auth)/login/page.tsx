import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";
import { SiteNav } from "@/components/site/SiteNav";

export const metadata: Metadata = { title: "Sign in — SignalGuard", robots: { index: false } };

function safeNext(next: string | undefined): string {
  return next && next.startsWith("/dashboard") && !next.startsWith("//") ? next : "/dashboard";
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <div className="min-h-screen bg-canvas">
      <SiteNav />
      <main className="mx-auto max-w-[400px] px-4 pt-20 pb-24">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-ink-primary">Sign in to SignalGuard</h1>
        <p className="mt-2 mb-8 text-[14px] text-ink-secondary">Monitor client funnels, alerts and status pages.</p>
        {error && (
          <p className="mb-4 rounded-[6px] border border-red-200 bg-status-critical-bg px-3 py-2 text-[13px] text-status-critical">
            That sign-in link is invalid or expired. Request a new one.
          </p>
        )}
        <LoginForm next={safeNext(next)} />
      </main>
    </div>
  );
}
