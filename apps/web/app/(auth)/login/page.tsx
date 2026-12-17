import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { LoginForm } from "@/components/auth/LoginForm";
import { enabledAuthProviders } from "@/lib/auth-settings";
import { safeNextPath } from "@/lib/next-path";

export const metadata: Metadata = { title: "Sign in — SignalGuard", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const providers = await enabledAuthProviders();
  return (
    <AuthFrame
      hero={
        <>
          <p className="text-[14px] text-white/85">Welcome back,</p>
          <h1 className="mt-1 text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">Sign in to SignalGuard</h1>
          <p className="mt-3 max-w-sm text-[15px] text-white/85">Monitor client funnels, incident alerts and status pages in one place.</p>
        </>
      }
    >
      {error && (
        <p className="mb-3 rounded-full bg-status-critical-bg px-4 py-2.5 text-[14px] font-medium text-status-critical">
          That sign-in link is invalid or expired. Request a new one.
        </p>
      )}
      <LoginForm next={safeNextPath(next)} googleEnabled={providers.google} codeEntry={Boolean(process.env.SEND_EMAIL_HOOK_SECRET)} />
    </AuthFrame>
  );
}
