import type { ReactNode } from "react";
import { PLAN_LIMITS } from "@signalguard/core";
import { switchWorkspace } from "@/app/dashboard/actions";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Dashboard — SignalGuard", robots: { index: false } };

const NAV = [
  { href: "/dashboard", label: "Fleet" },
  { href: "/dashboard/incidents", label: "Incidents" },
  { href: "/dashboard/settings", label: "Settings" },
  { href: "/dashboard/billing", label: "Billing" },
];

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, workspace, workspaces } = await getWorkspaceContext();
  const plan = PLAN_LIMITS[workspace.plan_tier];

  return (
    <div className="min-h-screen bg-canvas md:flex">
      <aside className="border-b border-border-hairline bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex h-full flex-col gap-6 p-4">
          <a href="/" className="text-[15px] font-semibold tracking-tight text-ink-primary">SignalGuard</a>

          <div>
            {workspaces.length > 1 ? (
              <form action={switchWorkspace} className="flex gap-1">
                <select name="workspace_id" defaultValue={workspace.id} aria-label="Workspace" className="min-w-0 flex-1 rounded-[6px] border border-border-strong bg-surface px-2 py-1.5 text-[13px]">
                  {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <button className="rounded-[6px] border border-border-strong px-2 text-[12px]">Go</button>
              </form>
            ) : (
              <p className="truncate text-[13px] font-semibold text-ink-primary">{workspace.name}</p>
            )}
            <p className="mt-1 text-[12px] text-ink-tertiary">
              {plan.label} plan
              {workspace.billing_status !== "active" && (
                <span className="ml-1 font-semibold text-status-critical">· {workspace.billing_status.replace("_", " ")}</span>
              )}
            </p>
          </div>

          <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label="Dashboard">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="rounded-[6px] px-3 py-2 text-[13px] font-medium text-ink-secondary hover:bg-subtle hover:text-ink-primary">
                {n.label}
              </a>
            ))}
          </nav>

          <div className="mt-auto hidden border-t border-border-hairline pt-4 md:block">
            <p className="truncate text-[12px] text-ink-tertiary">{user.email}</p>
            <form action="/auth/signout" method="post">
              <button className="mt-2 text-[12px] font-medium text-ink-secondary hover:text-ink-primary">Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-8 sm:px-8">{children}</main>
    </div>
  );
}
