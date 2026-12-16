import { notFound, redirect } from "next/navigation";
import { TeamTabs } from "@/components/dashboard/TeamTabs";
import { RoleEditor } from "@/components/dashboard/team";
import { Card, PageHeader, Sheet } from "@/components/dashboard/ui";
import { loadTeam } from "@/lib/team";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Edit role — SignalGuard" };

export default async function EditRolePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getWorkspaceContext();
  const { roles } = await loadTeam(ctx);
  const role = roles.find((r) => r.id === id);
  if (!role) notFound();
  if (!role.editable) redirect("/dashboard/team/roles");

  return (
    <div className="max-w-5xl">
      <PageHeader title="Team" subtitle={`Edit the ${role.name} role.`} />
      <TeamTabs active="roles" />
      <Sheet>
        <Card title={role.name}>
          <RoleEditor
            roleId={role.id}
            name={role.name}
            description={role.description}
            permissions={role.permissions}
            grantable={ctx.permissions}
            membersWithRole={role.members}
          />
        </Card>
      </Sheet>
    </div>
  );
}
