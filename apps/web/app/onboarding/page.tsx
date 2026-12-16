import { redirect } from "next/navigation";
import { declineInvite } from "@/app/dashboard/team-actions";
import { OnboardingForm } from "@/components/dashboard/forms";
import { JoinWorkspaceButton } from "@/components/dashboard/team";
import { Hero } from "@/components/dashboard/ui";
import { SiteNav } from "@/components/site/SiteNav";
import { pendingInvitesForEmail } from "@/lib/invites";
import { requireUser } from "@/lib/workspace";

export const metadata = { title: "Create your workspace — SignalGuard", robots: { index: false } };

export default async function OnboardingPage() {
  const { supabase, user } = await requireUser();
  const { count } = await supabase.from("workspaces").select("id", { count: "exact", head: true });
  if ((count ?? 0) > 0) redirect("/dashboard");
  const invites = await pendingInvitesForEmail(user.email);

  return (
    <div className="min-h-screen pb-12">
      <SiteNav />
      <main className="mx-auto mt-8 max-w-[980px] px-3 sm:px-6">
        <div className="rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3">
          <div className="grid gap-3 rounded-[28px] bg-well p-3 md:grid-cols-2">
            <Hero className="flex min-h-[320px] flex-col justify-end" shapesClassName="-top-6 -right-10 h-[220px] w-[280px] sm:block">
              <p className="inline-flex w-fit rounded-full bg-white/15 px-3 py-1 text-[13px]">Step 1 of 2</p>
              <h1 className="mt-3 text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">Create your workspace</h1>
              <p className="mt-3 max-w-sm text-[15px] text-white/85">
                A workspace holds your monitored domains, alerts and client status pages. Agencies usually create one for the agency.
              </p>
            </Hero>
            <div className="flex flex-col justify-center p-2 sm:p-4">
              {invites.length > 0 && (
                <div className="mb-3 rounded-[22px] bg-surface p-6">
                  <h2 className="text-[16px] font-semibold text-ink-primary">You've been invited</h2>
                  <ul className="mt-3 space-y-3">
                    {invites.map((i) => (
                      <li key={i.id} className="rounded-[16px] bg-subtle p-4">
                        <p className="text-[14px] text-ink-primary">
                          Join <span className="font-semibold">{i.workspace_name}</span> as {i.role === "admin" ? "an admin" : "a member"}.
                        </p>
                        <div className="mt-3 flex flex-wrap items-start gap-2">
                          <JoinWorkspaceButton inviteId={i.id} label={`Join ${i.workspace_name}`} />
                          <form action={declineInvite}>
                            <input type="hidden" name="invite_id" value={i.id} />
                            <button className="px-3 py-2.5 text-[13px] font-medium text-ink-secondary hover:text-ink-primary">Decline</button>
                          </form>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-[13px] text-ink-tertiary">Or create your own workspace below.</p>
                </div>
              )}
              <div className="rounded-[22px] bg-surface p-6">
                <OnboardingForm />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
