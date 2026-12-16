import {
  OWNER_DESCRIPTION,
  OWNER_ROLE_NAME,
  PERMISSIONS,
  normalizePermissions,
  permissionsWithin,
  type Permission,
  type SystemRoleKey,
} from "@signalguard/core";
import { getSupabaseServiceClient } from "@/lib/supabase";
import type { WorkspaceContext } from "@/lib/workspace";

export interface RoleView {
  id: string;
  name: string;
  description: string;
  permissions: Permission[];
  systemKey: SystemRoleKey | null;
  members: number;
  /** The signed-in user may give this role to someone (it's within their own permissions). */
  assignable: boolean;
  /** A custom role the signed-in user may edit or delete. */
  editable: boolean;
}

export interface MemberView {
  userId: string;
  email: string | null;
  isOwner: boolean;
  roleId: string | null;
  roleName: string;
  joinedAt: string;
  /** The signed-in user may change this person's role or remove them. */
  manageable: boolean;
}

const SYSTEM_ORDER: Record<string, number> = { admin: 0, member: 1, viewer: 2 };

export const OWNER_VIEW = { name: OWNER_ROLE_NAME, description: OWNER_DESCRIPTION, permissions: [...PERMISSIONS] as Permission[] };

/** Built-in and custom roles with member counts, and the team, as the signed-in user may act on them. */
export async function loadTeam(ctx: WorkspaceContext): Promise<{ roles: RoleView[]; members: MemberView[] }> {
  const service = getSupabaseServiceClient();
  const [{ data: roleData }, { data: memberData }] = await Promise.all([
    service
      .from("workspace_roles")
      .select("id, workspace_id, system_key, name, description, permissions, created_at")
      .or(`workspace_id.is.null,workspace_id.eq.${ctx.workspace.id}`),
    service.rpc("get_workspace_members", { p_workspace_id: ctx.workspace.id }),
  ]);
  const members = (memberData ?? []) as { user_id: string; email: string | null; role: string; role_id: string | null; joined_at: string }[];
  const counts = new Map<string, number>();
  for (const m of members) if (m.role_id) counts.set(m.role_id, (counts.get(m.role_id) ?? 0) + 1);

  const roles: RoleView[] = ((roleData ?? []) as {
    id: string;
    workspace_id: string | null;
    system_key: SystemRoleKey | null;
    name: string;
    description: string;
    permissions: string[];
    created_at: string;
  }[])
    .sort((a, b) =>
      a.system_key && b.system_key
        ? SYSTEM_ORDER[a.system_key]! - SYSTEM_ORDER[b.system_key]!
        : a.system_key
          ? -1
          : b.system_key
            ? 1
            : a.created_at.localeCompare(b.created_at)
    )
    .map((r) => {
      const permissions = normalizePermissions(r.permissions);
      const within = permissionsWithin(permissions, ctx.permissions);
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        permissions,
        systemKey: r.system_key,
        members: counts.get(r.id) ?? 0,
        assignable: within,
        editable: r.workspace_id !== null && within && ctx.can("roles.manage"),
      };
    });

  const byId = new Map(roles.map((r) => [r.id, r]));
  const memberViews: MemberView[] = members.map((m) => {
    const isOwner = m.role === "owner";
    const role = m.role_id ? byId.get(m.role_id) : undefined;
    return {
      userId: m.user_id,
      email: m.email,
      isOwner,
      roleId: m.role_id,
      roleName: isOwner ? OWNER_ROLE_NAME : (role?.name ?? "Unknown role"),
      joinedAt: m.joined_at,
      manageable: !isOwner && m.user_id !== ctx.user.id && ctx.can("team.manage") && Boolean(role?.assignable),
    };
  });
  return { roles, members: memberViews };
}
