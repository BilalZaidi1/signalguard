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
    <div className="flex min-h-dvh flex-col bg-shell md:flex-row">
      <NavRail initials={initialsOf(user.email ?? workspace.name)} openIncidents={openIncidents ?? 0} />
      <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline bg-shell/90 px-4 py-3 backdrop-blur-md sm:px-6 md:sticky md:top-0 md:z-20 lg:px-8">
            {workspaces.length > 1 ? (
              <form action={switchWorkspace} className="flex items-center gap-1 rounded-full bg-surface p-1 pl-3">
                <select name="workspace_id" defaultValue={workspace.id} aria-label="Workspace" className="min-w-0 bg-transparent text-[13px] font-medium outline-none">
                  {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <button className="rounded-full bg-subtle px-3 py-1 text-[12px] font-medium">Switch</button>
              </form>
            ) : (
              <span className="truncate text-[15px] font-semibold text-ink-primary">{workspace.name}</span>
            )}
            <a href="/dashboard/billing" className="rounded-full bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink-secondary hover:text-ink-primary">
              {plan.label} plan
              {workspace.billing_status !== "active" && (
                <span className="ml-1 font-semibold text-status-critical">· {workspace.billing_status.replace("_", " ")}</span>
              )}
            </a>
          </header>
          <main className="flex-1 px-4 pt-5 pb-10 sm:px-6 lg:px-8">
            {invites.map((i) => (
              <div key={i.id} className="mb-3 flex flex-wrap items-center gap-3 rounded-[22px] bg-sage-soft px-5 py-3">
                <p className="min-w-0 flex-1 text-[14px] text-ink-primary">
                  You've been invited to join <span className="font-semibold">{i.workspace_name}</span> with the {i.role_name} role.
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
  );
}
