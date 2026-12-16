import type { Metadata } from "next";
import { ROLE_DESCRIPTIONS } from "@signalguard/core";
import { JoinWorkspaceButton } from "@/components/dashboard/team";
import { Hero, primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { SiteNav } from "@/components/site/SiteNav";
import { findInviteByToken, normalizeEmail } from "@/lib/invites";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const metadata: Metadata = { title: "Join a workspace — SignalGuard", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const DEAD_INVITE: Record<string, { title: string; body: string }> = {
  missing: { title: "This invite link doesn't work", body: "Check you copied the whole link, or ask the person who invited you for a new one." },
  expired: { title: "This invite has expired", body: "Invites last 7 days. Ask the person who invited you to send a new link." },
  revoked: { title: "This invite was withdrawn", body: "It was revoked or replaced by a newer invite. Use the latest link you were sent, or ask for a new one." },
  used: { title: "This invite was already used", body: "Sign in to open the workspace." },
};

function Frame({ hero, children }: { hero: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-screen pb-12">
      <SiteNav />
      <main className="mx-auto mt-8 max-w-[980px] px-3 sm:px-6">
        <div className="rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3">
          <div className="grid gap-3 rounded-[28px] bg-well p-3 md:grid-cols-2">
            <Hero className="flex min-h-[320px] flex-col justify-end" shapesClassName="-top-6 -right-10 h-[220px] w-[280px] sm:block">
              {hero}
            </Hero>
            <div className="flex flex-col justify-center p-2 sm:p-4">
              <div className="rounded-[22px] bg-surface p-6">{children}</div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const lookup = await findInviteByToken(token);
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (lookup.status !== "valid") {
    const copy = DEAD_INVITE[lookup.status]!;
    return (
      <Frame hero={<h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">{copy.title}</h1>}>
        <p className="text-[15px] text-ink-secondary">{copy.body}</p>
        <a href={user ? "/dashboard" : "/login"} className={`${primaryButton} mt-5`}>
          {user ? "Open your dashboard" : "Sign in"}
        </a>
      </Frame>
    );
  }

  const { invite } = lookup;
  const hero = (
    <>
      <p className="inline-flex w-fit rounded-full bg-white/15 px-3 py-1 text-[13px]">You're invited</p>
      <h1 className="mt-3 text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">Join {invite.workspace_name} on SignalGuard</h1>
      <p className="mt-3 max-w-sm text-[15px] text-white/85">
        Monitor client checkouts for broken tracking and consent leaks, with alerts for the whole team.
      </p>
    </>
  );
  const roleLine = (
    <p className="text-[14px] text-ink-secondary">
      You'll join as <span className="font-semibold text-ink-primary">{invite.role === "admin" ? "an admin" : "a member"}</span>:{" "}
      {ROLE_DESCRIPTIONS[invite.role].charAt(0).toLowerCase() + ROLE_DESCRIPTIONS[invite.role].slice(1)}
    </p>
  );

  if (!user) {
    return (
      <Frame hero={hero}>
        <p className="text-[15px] text-ink-primary">
          This invite is for <span className="font-semibold">{invite.email}</span>.
        </p>
        <div className="mt-2">{roleLine}</div>
        <a href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className={`${primaryButton} mt-5 w-full`}>
          Sign in to accept
        </a>
        <p className="mt-3 text-[12px] text-ink-tertiary">Sign in with {invite.email}. New to SignalGuard? Signing in creates your account.</p>
      </Frame>
    );
  }

  if (normalizeEmail(user.email) !== invite.email) {
    return (
      <Frame hero={hero}>
        <p className="text-[15px] text-ink-primary">
          This invite is for <span className="font-semibold">{invite.email}</span>, but you're signed in as{" "}
          <span className="font-semibold">{user.email}</span>.
        </p>
        <p className="mt-2 text-[14px] text-ink-secondary">Sign out, then sign in with {invite.email} to accept it.</p>
        <form action={`/auth/signout?next=${encodeURIComponent(`/invite/${token}`)}`} method="post" className="mt-5">
          <button className={`${primaryButton} w-full`}>Sign out and switch account</button>
        </form>
        <a href="/dashboard" className={`${secondaryButton} mt-2 w-full`}>
          Back to my dashboard
        </a>
      </Frame>
    );
  }

  return (
    <Frame hero={hero}>
      <p className="text-[15px] text-ink-primary">
        Signed in as <span className="font-semibold">{user.email}</span>.
      </p>
      <div className="mt-2">{roleLine}</div>
      <div className="mt-5">
        <JoinWorkspaceButton token={token} label={`Join ${invite.workspace_name}`} className={`${primaryButton} w-full`} />
      </div>
    </Frame>
  );
}
