import { Check, Minus, Plus } from "lucide-react";
import { PERMISSIONS, PERMISSION_GROUPS, PERMISSION_INFO, PLAN_LIMITS } from "@signalguard/core";
import { TeamTabs } from "@/components/dashboard/TeamTabs";
import { DeleteRoleForm } from "@/components/dashboard/team";
import { Card, PageHeader, Sheet, primaryButton } from "@/components/dashboard/ui";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { OWNER_VIEW, loadTeam } from "@/lib/team";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Roles & permissions — SignalGuard" };

export default async function RolesPage({ searchParams }: { searchParams: Promise<{ saved?: string; deleted?: string }> }) {
  const { saved, deleted } = await searchParams;
  const ctx = await getWorkspaceContext();
  const plan = PLAN_LIMITS[ctx.workspace.plan_tier];
  const teamPlan = plan.seats > 1;
  const canManageRoles = ctx.can("roles.manage") && teamPlan;
  const [{ roles }, { data: inviteData }] = await Promise.all([
    loadTeam(ctx),
    getSupabaseServiceClient()
      .from("workspace_invites")
      .select("role_id")
      .eq("workspace_id", ctx.workspace.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString()),
  ]);
  const openInvitesByRole = new Map<string, number>();
  for (const i of (inviteData ?? []) as { role_id: string }[]) openInvitesByRole.set(i.role_id, (openInvitesByRole.get(i.role_id) ?? 0) + 1);
  const savedRole = saved ? roles.find((r) => r.id === saved) : undefined;
  const columns = [{ id: "owner", name: OWNER_VIEW.name, permissions: OWNER_VIEW.permissions }, ...roles];

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Team"
        subtitle="Roles decide what each person can change. Everyone in the workspace can see its domains, runs and incidents."
        actions={
          canManageRoles ? (
            <a href="/dashboard/team/roles/new" className={primaryButton}>
              <Plus className="h-4 w-4" /> New role
            </a>
          ) : undefined
        }
      />
      <TeamTabs active="roles" />
      <Sheet className="space-y-3">
        {savedRole && (
          <p role="status" className="rounded-[14px] bg-status-healthy-bg px-4 py-3 text-[13px] text-status-healthy">
            {savedRole.name} saved.
          </p>
        )}
        {deleted && (
          <p role="status" className="rounded-[14px] bg-status-healthy-bg px-4 py-3 text-[13px] text-status-healthy">
            Role deleted. Anyone who had it moved to the role you picked.
          </p>
        )}
        {!teamPlan && (
          <p className="rounded-[14px] bg-subtle px-4 py-3 text-[13px] text-ink-secondary">
            Teams and custom roles are on the Agency and Scale plans. The built-in roles are listed below.
          </p>
        )}

        <Card title="Roles">
          <ul className="divide-y divide-border-hairline">
            <li className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink-primary">
                  {OWNER_VIEW.name}
                  <span className="rounded-full bg-forest px-2 py-0.5 text-[11px] font-semibold text-white">1 person</span>
                </p>
                <p className="mt-0.5 text-[13px] text-ink-secondary">{OWNER_VIEW.description}</p>
              </div>
              <p className="text-[12px] text-ink-tertiary">All {PERMISSIONS.length} permissions</p>
            </li>
            {roles.map((r) => {
              const inUse = r.members + (openInvitesByRole.get(r.id) ?? 0);
              const replacements = roles
                .filter((x) => x.id !== r.id && x.assignable)
                .map((x) => ({ id: x.id, name: x.name, description: x.description }));
              return (
                <li key={r.id} className="flex flex-wrap items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink-primary">
                      {r.name}
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.systemKey ? "bg-subtle text-ink-secondary" : "bg-sky/15 text-sky"}`}>
                        {r.systemKey ? "Built-in" : "Custom"}
                      </span>
                      <span className="rounded-full bg-sage-soft px-2 py-0.5 text-[11px] font-semibold text-forest">
                        {r.members} {r.members === 1 ? "person" : "people"}
                      </span>
                    </p>
                    {r.description && <p className="mt-0.5 text-[13px] text-ink-secondary">{r.description}</p>}
                  </div>
                  <div className="flex w-full flex-wrap items-center justify-end gap-3 sm:w-auto">
                    <p className="text-[12px] text-ink-tertiary">
                      {r.permissions.length} of {PERMISSIONS.length} permissions
                    </p>
                    {canManageRoles && r.assignable && (
                      <a href={`/dashboard/team/roles/new?from=${r.id}`} className="text-[13px] font-medium text-forest hover:underline">
                        Duplicate
                      </a>
                    )}
                    {r.editable && (
                      <a href={`/dashboard/team/roles/${r.id}`} className="text-[13px] font-medium text-forest hover:underline">
                        Edit
                      </a>
                    )}
                    {r.editable && <DeleteRoleForm roleId={r.id} roleName={r.name} inUse={inUse} replacements={replacements} />}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card title="Compare permissions">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
              <caption className="sr-only">Which permissions each role has</caption>
              <thead>
                <tr className="text-[12px] text-ink-tertiary">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Permission
                  </th>
                  {columns.map((c) => (
                    <th key={c.id} scope="col" className="px-2 py-2 text-center font-semibold whitespace-nowrap text-ink-primary">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              {PERMISSION_GROUPS.map((g) => (
                <tbody key={g.title} className="border-t border-border-hairline">
                  <tr>
                    <th scope="colgroup" colSpan={columns.length + 1} className="pt-3 pb-1 text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
                      {g.title}
                    </th>
                  </tr>
                  {g.permissions.map((p) => (
                    <tr key={p} className="border-t border-border-hairline/60">
                      <th scope="row" className="py-2 pr-3 font-medium text-ink-primary">
                        {PERMISSION_INFO[p].label}
                        <span className="block text-[12px] font-normal text-ink-tertiary">{PERMISSION_INFO[p].description}</span>
                      </th>
                      {columns.map((c) => {
                        const has = c.permissions.includes(p);
                        return (
                          <td key={c.id} className="px-2 py-2 text-center">
                            {has ? (
                              <Check className="mx-auto h-4 w-4 text-forest" aria-label="Yes" />
                            ) : (
                              <Minus className="mx-auto h-4 w-4 text-ink-tertiary/60" aria-label="No" />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </Card>
      </Sheet>
    </div>
  );
}
