import type { ReactNode } from "react";
import { PLAN_LIMITS } from "@signalguard/core";
import { switchWorkspace } from "@/app/dashboard/actions";
import { declineInvite } from "@/app/dashboard/team-actions";
import { JoinWorkspaceButton } from "@/components/dashboard/team";
import { NavRail } from "@/components/dashboard/NavRail";
import { pendingInvitesForEmail } from "@/lib/invites";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Dashboard — SignalGuard", robots: { index: false } };

function initialsOf(nameOrEmail: string): string {
  const base = nameOrEmail.split("@")[0] ?? "";
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "S") + (parts[1]?.[0] ?? "")).toUpperCase();
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { supabase, user, workspace, workspaces } = await getWorkspaceContext();
  const plan = PLAN_LIMITS[workspace.plan_tier];
  const [{ count: openIncidents }, invites] = await Promise.all([
    supabase.from("incidents").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).eq("status", "open"),
    pendingInvitesForEmail(user.email, workspaces.map((w) => w.id)),
  ]);

  return (
    <div className="min-h-screen p-2 sm:p-4 lg:p-6">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[1440px] flex-col overflow-hidden rounded-[32px] bg-frame shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] md:flex-row lg:min-h-[calc(100vh-3rem)]">
        <NavRail initials={initialsOf(user.email ?? workspace.name)} openIncidents={openIncidents ?? 0} />
        <div className="min-w-0 flex-1 bg-well md:rounded-l-[28px]">
          <div className="flex flex-wrap items-center justify-end gap-2 px-5 pt-4 sm:px-8">
            {workspaces.length > 1 ? (
              <form action={switchWorkspace} className="flex items-center gap-1 rounded-full bg-surface p-1 pl-3">
                <select name="workspace_id" defaultValue={workspace.id} aria-label="Workspace" className="min-w-0 bg-transparent text-[13px] font-medium outline-none">
                  {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <button className="rounded-full bg-subtle px-3 py-1 text-[12px] font-medium">Switch</button>
              </form>
            ) : (
              <span className="rounded-full bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink-primary">{workspace.name}</span>
            )}
            <a href="/dashboard/billing" className="rounded-full bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink-secondary hover:text-ink-primary">
              {plan.label} plan
              {workspace.billing_status !== "active" && (
                <span className="ml-1 font-semibold text-status-critical">· {workspace.billing_status.replace("_", " ")}</span>
              )}
            </a>
          </div>
          <main className="px-4 pt-2 pb-8 sm:px-8">
            {invites.map((i) => (
              <div key={i.id} className="mb-3 flex flex-wrap items-center gap-3 rounded-[22px] bg-sage-soft px-5 py-3">
                <p className="min-w-0 flex-1 text-[14px] text-ink-primary">
                  You've been invited to join <span className="font-semibold">{i.workspace_name}</span> as {i.role === "admin" ? "an admin" : "a member"}.
                </p>
                <JoinWorkspaceButton inviteId={i.id} label="Join" />
                <form action={declineInvite}>
                  <input type="hidden" name="invite_id" value={i.id} />
                  <button className="px-2 py-2 text-[13px] font-medium text-ink-secondary hover:text-ink-primary">Decline</button>
                </form>
              </div>
            ))}
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
