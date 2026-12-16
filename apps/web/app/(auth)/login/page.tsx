import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";
import { Hero } from "@/components/dashboard/ui";
import { SiteNav } from "@/components/site/SiteNav";

export const metadata: Metadata = { title: "Sign in — SignalGuard", robots: { index: false } };

function safeNext(next: string | undefined): string {
  return next && next.startsWith("/dashboard") && !next.startsWith("//") ? next : "/dashboard";
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <div className="min-h-screen pb-12">
      <SiteNav />
      <main className="mx-auto mt-8 max-w-[980px] px-3 sm:px-6">
        <div className="rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3">
          <div className="grid gap-3 rounded-[28px] bg-well p-3 md:grid-cols-2">
            <Hero className="flex min-h-[320px] flex-col justify-end" shapesClassName="-top-6 -right-10 h-[220px] w-[280px] sm:block">
              <p className="text-[14px] text-white/85">Welcome back,</p>
              <h1 className="mt-1 text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">Sign in to SignalGuard</h1>
              <p className="mt-3 max-w-sm text-[15px] text-white/85">Monitor client funnels, incident alerts and status pages in one place.</p>
            </Hero>
            <div className="flex flex-col justify-center p-2 sm:p-4">
              {error && (
                <p className="mb-3 rounded-full bg-status-critical-bg px-4 py-2.5 text-[14px] font-medium text-status-critical">
                  That sign-in link is invalid or expired. Request a new one.
                </p>
              )}
              <LoginForm next={safeNext(next)} />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
