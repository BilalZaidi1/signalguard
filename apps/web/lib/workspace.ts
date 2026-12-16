import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  OWNER_ROLE_NAME,
  PERMISSIONS,
  SYSTEM_ROLES,
  deniedMessage,
  normalizePermissions,
  type Permission,
  type PlanTier,
} from "@signalguard/core";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export const WORKSPACE_COOKIE = "sg_ws";

export interface WorkspaceSummary {
  id: string;
  slug: string;
  name: string;
  plan_tier: PlanTier;
  billing_status: "active" | "past_due" | "canceled" | "paused";
  digest_timezone: string;
  digest_day_hour: string;
  owner_user_id: string;
  slack_webhook_url_enc: string | null;
  email_alerts_enabled: boolean;
  paddle_customer_id: string | null;
  brand_logo_url: string | null;
  billing_interval: "month" | "year" | null;
}

interface MembershipRow {
  workspace_id: string;
  role: "owner" | "member";
  role_id: string | null;
  workspace_roles: { id: string; name: string; permissions: string[] | null } | null;
}

export async function requireUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/**
 * Signed-in user plus their current workspace (chosen by cookie, else the first) and what their role
 * lets them do there. Redirects to onboarding if they belong to none.
 */
export async function getWorkspaceContext() {
  const { supabase, user } = await requireUser();
  const [{ data }, { data: memberships }] = await Promise.all([
    supabase
      .from("workspaces")
      .select(
        "id, slug, name, plan_tier, billing_status, digest_timezone, digest_day_hour, owner_user_id, slack_webhook_url_enc, email_alerts_enabled, paddle_customer_id, brand_logo_url, billing_interval"
      )
      .order("created_at", { ascending: true }),
    supabase.from("workspace_members").select("workspace_id, role, role_id, workspace_roles(id, name, permissions)").eq("user_id", user.id),
  ]);
  const workspaces = (data ?? []) as WorkspaceSummary[];
  if (workspaces.length === 0) redirect("/onboarding");

  const selectedId = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const workspace = workspaces.find((w) => w.id === selectedId) ?? workspaces[0]!;
  const membership = ((memberships ?? []) as unknown as MembershipRow[]).find((m) => m.workspace_id === workspace.id);
  const isOwner = workspace.owner_user_id === user.id;
  const permissions: Permission[] = isOwner ? [...PERMISSIONS] : normalizePermissions(membership?.workspace_roles?.permissions);
  const held = new Set<Permission>(permissions);

  return {
    supabase,
    user,
    workspace,
    workspaces,
    isOwner,
    roleId: isOwner ? null : (membership?.role_id ?? null),
    roleName: isOwner ? OWNER_ROLE_NAME : (membership?.workspace_roles?.name ?? SYSTEM_ROLES.viewer.name),
    permissions,
    can: (permission: Permission) => held.has(permission),
  };
}

export type WorkspaceContext = Awaited<ReturnType<typeof getWorkspaceContext>>;

/** For server actions: the context, or a plain-words error when the role lacks the permission. */
export async function contextWith(permission: Permission): Promise<{ ctx: WorkspaceContext; error: null } | { ctx: WorkspaceContext; error: string }> {
  const ctx = await getWorkspaceContext();
  return ctx.can(permission) ? { ctx, error: null } : { ctx, error: deniedMessage(permission) };
}

/** What the user may do in a workspace, read with their own client (RLS shows only their memberships). */
export async function permissionsInWorkspace(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
  workspaceId: string
): Promise<Permission[]> {
  const { data } = await supabase
    .from("workspace_members")
    .select("role, workspace_roles(permissions)")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return [];
  if (data.role === "owner") return [...PERMISSIONS];
  return normalizePermissions((data.workspace_roles as unknown as { permissions: string[] | null } | null)?.permissions);
}
