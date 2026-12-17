import type { Metadata } from "next";
import Link from "next/link";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { primaryButton } from "@/components/dashboard/ui";
import { safeNextPath } from "@/lib/next-path";

export const metadata: Metadata = { title: "Continue — SignalGuard", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const COPY: Record<string, { eyebrow: string; title: string; body: string; button: string }> = {
  email: {
    eyebrow: "Sign in",
    title: "Sign in to SignalGuard",
    body: "You're one click away from your dashboard.",
    button: "Continue to SignalGuard",
  },
  invite: {
    eyebrow: "Invitation",
    title: "Accept your invite",
    body: "Accept to create your account and open SignalGuard.",
    button: "Accept invite",
  },
  recovery: {
    eyebrow: "Account access",
    title: "Get back into your account",
    body: "Continue to sign in to SignalGuard.",
    button: "Continue to SignalGuard",
  },
  email_change: {
    eyebrow: "Email change",
    title: "Confirm your new email",
    body: "Confirm to finish changing the email address on your account.",
    button: "Confirm the change",
  },
};

/**
 * Landing page for links in SignalGuard's auth emails. Opening it doesn't use the link:
 * the button posts to /auth/verify. Email security scanners that open every link would
 * otherwise use up the one-time token before the person clicks.
 */
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string }>;
}) {
  const { token_hash: tokenHash, type, next } = await searchParams;
  const copy = type ? COPY[type] : undefined;
  const valid = Boolean(copy && tokenHash && /^[A-Za-z0-9_-]{16,200}$/.test(tokenHash));

  return (
    <AuthFrame
      hero={
        <>
          <p className="text-[14px] text-white/85">{copy?.eyebrow ?? "Sign in"}</p>
          <h1 className="mt-1 text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">{copy?.title ?? "Sign in to SignalGuard"}</h1>
          <p className="mt-3 max-w-sm text-[15px] text-white/85">Conversion and consent monitoring for agencies and stores.</p>
        </>
      }
    >
      <div className="rounded-[22px] bg-surface p-6">
        {valid && copy ? (
          <form method="post" action="/auth/verify" className="space-y-4">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={type} />
            <input type="hidden" name="next" value={safeNextPath(next)} />
            <p className="text-[15px] font-semibold text-ink-primary">{copy.body}</p>
            <button type="submit" className={`${primaryButton} w-full justify-center`}>
              {copy.button}
            </button>
            <p className="text-[12px] leading-relaxed text-ink-tertiary">
              We ask for this extra click so email security scanners can&apos;t use your link before you do. The link works once.
            </p>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-[15px] font-semibold text-ink-primary">This link is incomplete</p>
            <p className="text-[13px] text-ink-secondary">Some email apps cut long links short. Request a new sign-in link and open it again.</p>
            <Link href="/login" className={`${primaryButton} w-full justify-center`}>
              Get a new sign-in link
            </Link>
          </div>
        )}
      </div>
    </AuthFrame>
  );
}
