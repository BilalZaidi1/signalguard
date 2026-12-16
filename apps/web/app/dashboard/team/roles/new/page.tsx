import { redirect } from "next/navigation";
import { PLAN_LIMITS, normalizePermissions } from "@signalguard/core";
import { TeamTabs } from "@/components/dashboard/TeamTabs";
import { RoleEditor } from "@/components/dashboard/team";
import { Card, PageHeader, Sheet } from "@/components/dashboard/ui";
import { loadTeam } from "@/lib/team";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "New role — SignalGuard" };

export default async function NewRolePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const ctx = await getWorkspaceContext();
  if (!ctx.can("roles.manage") || PLAN_LIMITS[ctx.workspace.plan_tier].seats <= 1) redirect("/dashboard/team/roles");
  const { roles } = await loadTeam(ctx);
  const source = from ? roles.find((r) => r.id === from && r.assignable) : undefined;
  // A copy starts with the source's permissions, limited to what the editor may give.
  const permissions = normalizePermissions(source?.permissions ?? []).filter((p) => ctx.permissions.includes(p));

  return (
    <div className="max-w-5xl">
      <PageHeader title="Team" subtitle={source ? `New role, starting from ${source.name}.` : "New role."} />
      <TeamTabs active="roles" />
      <Sheet>
        <Card title={source ? `Copy of ${source.name}` : "Create a role"}>
          <RoleEditor
            name={source ? `${source.name} (copy)`.slice(0, 40) : ""}
            description={source?.description ?? ""}
            permissions={permissions}
            grantable={ctx.permissions}
          />
        </Card>
      </Sheet>
    </div>
  );
}
