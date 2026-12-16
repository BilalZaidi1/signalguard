import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { canManageWorkspace, type PlanTier, type WorkspaceRole } from "@signalguard/core";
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

export async function requireUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/**
 * Signed-in user plus their current workspace (chosen by cookie, else the first) and their role in it.
 * Redirects to onboarding if they belong to none.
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
    supabase.from("workspace_members").select("workspace_id, role").eq("user_id", user.id),
  ]);
  const workspaces = (data ?? []) as WorkspaceSummary[];
  if (workspaces.length === 0) redirect("/onboarding");

  const selectedId = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const workspace = workspaces.find((w) => w.id === selectedId) ?? workspaces[0]!;
  const role: WorkspaceRole =
    workspace.owner_user_id === user.id
      ? "owner"
      : ((memberships ?? []).find((m) => m.workspace_id === workspace.id)?.role as WorkspaceRole | undefined) ?? "member";
  return {
    supabase,
    user,
    workspace,
    workspaces,
    role,
    isOwner: role === "owner",
    canManage: canManageWorkspace(role),
  };
}
