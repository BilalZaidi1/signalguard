"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  MAX_CUSTOM_ROLES,
  PLAN_LIMITS,
  SYSTEM_ROLES,
  deniedMessage,
  normalizePermissions,
  permissionsWithin,
  roleNameError,
} from "@signalguard/core";
import {
  acceptInvite,
  findInviteById,
  findInviteByToken,
  inviteExpiry,
  inviteUrl,
  newInviteToken,
  normalizeEmail,
  sendInviteEmail,
} from "@/lib/invites";
import { isEmailConfigured } from "@/lib/email";
import { enforcePublicIpRateLimit } from "@/lib/security";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { getWorkspaceContext, requireUser, WORKSPACE_COOKIE, type WorkspaceContext } from "@/lib/workspace";
import type { ActionState } from "./actions";

interface MemberRow {
  user_id: string;
  email: string | null;
  role: "owner" | "member";
  role_id: string | null;
  joined_at: string;
}

interface RoleRow {
  id: string;
  workspace_id: string | null;
  system_key: string | null;
  name: string;
  permissions: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function listMembers(workspaceId: string): Promise<MemberRow[]> {
  const { data } = await getSupabaseServiceClient().rpc("get_workspace_members", { p_workspace_id: workspaceId });
  return (data ?? []) as MemberRow[];
}

/** A built-in role, or a custom role of this workspace. */
async function loadRole(workspaceId: string, roleId: unknown): Promise<RoleRow | null> {
  const id = String(roleId ?? "");
  if (!UUID.test(id)) return null;
  const { data } = await getSupabaseServiceClient()
    .from("workspace_roles")
    .select("id, workspace_id, system_key, name, permissions")
    .eq("id", id)
    .maybeSingle();
  if (!data || (data.workspace_id !== null && data.workspace_id !== workspaceId)) return null;
  return data as RoleRow;
}

async function rolePermissions(workspaceId: string, member: MemberRow): Promise<string[]> {
  if (member.role === "owner") return ["*owner*"];
  return (await loadRole(workspaceId, member.role_id))?.permissions ?? [];
}

/** People can only give out, change or take away access that their own permissions cover. */
function covers(ctx: WorkspaceContext, permissions: readonly string[]): boolean {
  return permissionsWithin(permissions, ctx.permissions);
}

function setWorkspaceCookie(store: Awaited<ReturnType<typeof cookies>>, id: string) {
  store.set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 31536000 });
}

/* ---------- Invites ---------- */

export async function inviteMember(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("team.invite")) return { ok: false, message: deniedMessage("team.invite") };
  const seats = PLAN_LIMITS[ctx.workspace.plan_tier].seats;
  if (seats <= 1) return { ok: false, message: "Team members are on the Agency and Scale plans." };

  const email = normalizeEmail(formData.get("email"));
  if (!email) return { ok: false, message: "Enter a valid email address." };
  const role = await loadRole(ctx.workspace.id, formData.get("role_id"));
  if (!role) return { ok: false, message: "Pick a role for them." };
  if (!covers(ctx, role.permissions)) {
    return { ok: false, message: `You can't invite someone as ${role.name}: it can do things your role can't.` };
  }

  const service = getSupabaseServiceClient();
  const now = new Date().toISOString();
  const [members, { data: pending }] = await Promise.all([
    listMembers(ctx.workspace.id),
    service
      .from("workspace_invites")
      .select("id, email")
      .eq("workspace_id", ctx.workspace.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", now),
  ]);
  if (members.some((m) => m.email?.toLowerCase() === email)) return { ok: false, message: `${email} is already in this workspace.` };
  const otherInvites = (pending ?? []).filter((p) => p.email !== email).length;
  if (members.length + otherInvites >= seats) {
    return {
      ok: false,
      message: `All ${seats} seats are taken by members and open invites. Remove someone or revoke an invite first.`,
    };
  }

  const limit = await enforcePublicIpRateLimit(`invite:${ctx.workspace.id}`, 20);
  if (!limit.allowed) return { ok: false, message: "That's a lot of invites in an hour. Try again later." };

  // Re-inviting someone replaces their earlier invite, so only the newest link works.
  await service
    .from("workspace_invites")
    .update({ revoked_at: now })
    .eq("workspace_id", ctx.workspace.id)
    .eq("email", email)
    .is("accepted_at", null)
    .is("revoked_at", null);

  const { raw, hash } = newInviteToken();
  const { error } = await service.from("workspace_invites").insert({
    workspace_id: ctx.workspace.id,
    email,
    role_id: role.id,
    token_hash: hash,
    invited_by: ctx.user.id,
    expires_at: inviteExpiry(),
  });
  if (error) return { ok: false, message: "Could not create the invite. Try again." };

  const link = inviteUrl(raw);
  const sent = isEmailConfigured()
    ? await sendInviteEmail({ to: email, workspaceName: ctx.workspace.name, inviterEmail: ctx.user.email ?? null, roleName: role.name, link })
    : null;
  revalidatePath("/dashboard/team");
  return {
    ok: true,
    message: sent?.ok
      ? `Invite emailed to ${email}. You can also copy the link.`
      : `Invite created for ${email}. Copy the link and send it to them${sent ? " (the email couldn't be sent)" : ""}.`,
    secret: link,
  };
}

async function openInviteYouCanManage(ctx: WorkspaceContext, inviteId: unknown) {
  const invite = await findInviteById(String(inviteId ?? ""));
  if (!invite || invite.workspace_id !== ctx.workspace.id || invite.accepted_at || invite.revoked_at) return { invite: null, error: "That invite is no longer open." };
  const role = await loadRole(ctx.workspace.id, invite.role_id);
  if (!covers(ctx, role?.permissions ?? [])) return { invite: null, error: `This invite is for the ${invite.role_name} role, which can do things your role can't.` };
  return { invite, error: null };
}

/** A fresh link (the old one stops working) with a new 7-day expiry, emailed again when email is set up. */
export async function renewInvite(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("team.invite")) return { ok: false, message: deniedMessage("team.invite") };
  const { invite, error: inviteError } = await openInviteYouCanManage(ctx, formData.get("invite_id"));
  if (!invite) return { ok: false, message: inviteError };
  const limit = await enforcePublicIpRateLimit(`invite:${ctx.workspace.id}`, 20);
  if (!limit.allowed) return { ok: false, message: "That's a lot of invites in an hour. Try again later." };

  const { raw, hash } = newInviteToken();
  const { error } = await getSupabaseServiceClient()
    .from("workspace_invites")
    .update({ token_hash: hash, expires_at: inviteExpiry() })
    .eq("id", invite.id);
  if (error) return { ok: false, message: "Could not renew the invite." };
  const link = inviteUrl(raw);
  const sent = isEmailConfigured()
    ? await sendInviteEmail({ to: invite.email, workspaceName: ctx.workspace.name, inviterEmail: ctx.user.email ?? null, roleName: invite.role_name, link })
    : null;
  revalidatePath("/dashboard/team");
  return { ok: true, message: sent?.ok ? `New invite emailed to ${invite.email}.` : "New link ready. The old one no longer works.", secret: link };
}

export async function revokeInvite(formData: FormData) {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("team.invite")) throw new Error(deniedMessage("team.invite"));
  const { invite, error } = await openInviteYouCanManage(ctx, formData.get("invite_id"));
  if (!invite) throw new Error(error);
  await getSupabaseServiceClient()
    .from("workspace_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", invite.id)
    .is("accepted_at", null);
  revalidatePath("/dashboard/team");
}

/* ---------- Members ---------- */

export async function changeMemberRole(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("team.manage")) return { ok: false, message: deniedMessage("team.manage") };
  const userId = String(formData.get("user_id") ?? "");
  if (userId === ctx.user.id) return { ok: false, message: "You can't change your own role. Ask the owner or another admin." };
  const target = (await listMembers(ctx.workspace.id)).find((m) => m.user_id === userId);
  if (!target) return { ok: false, message: "That person isn't in this workspace." };
  if (target.role === "owner") return { ok: false, message: "The owner's role changes only by transferring ownership." };
  const email = target.email ?? "This member";
  if (!covers(ctx, await rolePermissions(ctx.workspace.id, target))) {
    return { ok: false, message: `${email} can do things your role can't, so you can't change their role.` };
  }
  const role = await loadRole(ctx.workspace.id, formData.get("role_id"));
  if (!role) return { ok: false, message: "Pick a role." };
  if (!covers(ctx, role.permissions)) return { ok: false, message: `You can't give the ${role.name} role: it can do things your role can't.` };
  if (role.id === target.role_id) return { ok: true, message: `${email} already has the ${role.name} role.` };

  const { error } = await getSupabaseServiceClient()
    .from("workspace_members")
    .update({ role_id: role.id })
    .eq("workspace_id", ctx.workspace.id)
    .eq("user_id", userId)
    .neq("role", "owner");
  if (error) return { ok: false, message: "Could not change the role." };
  revalidatePath("/dashboard/team", "layout");
  return { ok: true, message: `${email} now has the ${role.name} role.` };
}

export async function removeMember(formData: FormData) {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("team.manage")) throw new Error(deniedMessage("team.manage"));
  const userId = String(formData.get("user_id") ?? "");
  if (userId === ctx.user.id) throw new Error("Use Leave workspace to remove yourself.");
  const target = (await listMembers(ctx.workspace.id)).find((m) => m.user_id === userId);
  if (!target || target.role === "owner") throw new Error("The owner can't be removed.");
  if (!covers(ctx, await rolePermissions(ctx.workspace.id, target))) throw new Error("This member can do things your role can't, so you can't remove them.");
  await getSupabaseServiceClient()
    .from("workspace_members")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("user_id", userId)
    .neq("role", "owner");
  revalidatePath("/dashboard/team", "layout");
}

export async function leaveWorkspace() {
  const ctx = await getWorkspaceContext();
  if (ctx.isOwner) redirect("/dashboard/team?leave=owner");
  await getSupabaseServiceClient().from("workspace_members").delete().eq("workspace_id", ctx.workspace.id).eq("user_id", ctx.user.id);
  (await cookies()).delete(WORKSPACE_COOKIE);
  redirect("/dashboard");
}

/** The new owner holds every permission, billing included; the previous owner becomes an Admin. */
export async function transferOwnership(formData: FormData) {
  const ctx = await getWorkspaceContext();
  if (!ctx.isOwner) throw new Error("Only the owner can transfer ownership.");
  const userId = String(formData.get("user_id") ?? "");
  const target = (await listMembers(ctx.workspace.id)).find((m) => m.user_id === userId);
  if (!target || target.role === "owner") throw new Error("Choose another member of this workspace.");
  const service = getSupabaseServiceClient();
  const { error } = await service.from("workspaces").update({ owner_user_id: userId, updated_at: new Date().toISOString() }).eq("id", ctx.workspace.id);
  if (error) throw new Error("Could not transfer ownership.");
  await service.from("workspace_members").update({ role: "owner", role_id: null }).eq("workspace_id", ctx.workspace.id).eq("user_id", userId);
  await service
    .from("workspace_members")
    .update({ role: "member", role_id: SYSTEM_ROLES.admin.id })
    .eq("workspace_id", ctx.workspace.id)
    .eq("user_id", ctx.user.id);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/team?transferred=1");
}

/* ---------- Custom roles ---------- */

export async function saveRole(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("roles.manage")) return { ok: false, message: deniedMessage("roles.manage") };
  if (PLAN_LIMITS[ctx.workspace.plan_tier].seats <= 1) return { ok: false, message: "Custom roles are on the Agency and Scale plans." };

  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const nameError = roleNameError(name);
  if (nameError) return { ok: false, message: nameError };
  const description = String(formData.get("description") ?? "").trim();
  if (description.length > 200) return { ok: false, message: "Keep the description under 200 characters." };
  const permissions = normalizePermissions(formData.getAll("permissions"));
  if (!covers(ctx, permissions)) return { ok: false, message: "You can only give a role permissions your own role has." };

  const service = getSupabaseServiceClient();
  const roleId = String(formData.get("role_id") ?? "");
  let savedId: string;
  if (roleId) {
    const existing = await loadRole(ctx.workspace.id, roleId);
    if (!existing) return { ok: false, message: "That role doesn't exist any more." };
    if (existing.workspace_id === null) return { ok: false, message: "Built-in roles can't be edited. Duplicate one to make your own." };
    if (!covers(ctx, existing.permissions)) return { ok: false, message: "This role can do things your role can't, so you can't edit it." };
    const { error } = await service
      .from("workspace_roles")
      .update({ name, description, permissions, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("workspace_id", ctx.workspace.id);
    if (error) return { ok: false, message: error.message.includes("duplicate") ? `There's already a role called ${name}.` : "Could not save the role." };
    savedId = existing.id;
  } else {
    const { count } = await service.from("workspace_roles").select("id", { count: "exact", head: true }).eq("workspace_id", ctx.workspace.id);
    if ((count ?? 0) >= MAX_CUSTOM_ROLES) return { ok: false, message: `A workspace can have up to ${MAX_CUSTOM_ROLES} custom roles.` };
    const { data, error } = await service
      .from("workspace_roles")
      .insert({ workspace_id: ctx.workspace.id, name, description, permissions, created_by: ctx.user.id })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: error?.message.includes("duplicate") ? `There's already a role called ${name}.` : "Could not create the role." };
    savedId = data.id;
  }
  revalidatePath("/dashboard/team", "layout");
  redirect(`/dashboard/team/roles?saved=${savedId}`);
}

/** Deletes a custom role. Anyone who has it, and any open invite for it, moves to the replacement role first. */
export async function deleteRole(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("roles.manage")) return { ok: false, message: deniedMessage("roles.manage") };
  const role = await loadRole(ctx.workspace.id, formData.get("role_id"));
  if (!role || role.workspace_id === null) return { ok: false, message: "Only custom roles can be deleted." };
  if (!covers(ctx, role.permissions)) return { ok: false, message: "This role can do things your role can't, so you can't delete it." };

  const service = getSupabaseServiceClient();
  const now = new Date().toISOString();
  const [{ count: members }, { count: invites }] = await Promise.all([
    service.from("workspace_members").select("user_id", { count: "exact", head: true }).eq("workspace_id", ctx.workspace.id).eq("role_id", role.id),
    service
      .from("workspace_invites")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", ctx.workspace.id)
      .eq("role_id", role.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", now),
  ]);
  if ((members ?? 0) + (invites ?? 0) > 0) {
    const replacement = await loadRole(ctx.workspace.id, formData.get("replacement_role_id"));
    if (!replacement || replacement.id === role.id) return { ok: false, message: "Pick the role that people with this role move to." };
    if (!covers(ctx, replacement.permissions)) return { ok: false, message: `You can't move people to ${replacement.name}: it can do things your role can't.` };
    const moved = await service.from("workspace_members").update({ role_id: replacement.id }).eq("workspace_id", ctx.workspace.id).eq("role_id", role.id);
    if (moved.error) return { ok: false, message: "Could not move members to the new role." };
    await service
      .from("workspace_invites")
      .update({ role_id: replacement.id })
      .eq("workspace_id", ctx.workspace.id)
      .eq("role_id", role.id)
      .is("accepted_at", null)
      .is("revoked_at", null);
  }
  const { error } = await service.from("workspace_roles").delete().eq("id", role.id).eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, message: "Could not delete the role. Try again." };
  revalidatePath("/dashboard/team", "layout");
  redirect("/dashboard/team/roles?deleted=1");
}

/* ---------- Joining ---------- */

/** Accept by link token or, for invites listed after sign-in, by id. Either way the email must match. */
export async function joinWorkspace(_: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireUser();
  const token = String(formData.get("token") ?? "");
  const inviteId = String(formData.get("invite_id") ?? "");
  const invite = token
    ? await findInviteByToken(token).then((r) => (r.status === "missing" ? null : r.invite))
    : await findInviteById(inviteId);
  if (!invite) return { ok: false, message: "This invite doesn't exist. Ask for a new one." };
  const result = await acceptInvite(invite, user);
  if (!result.ok) return { ok: false, message: result.message };
  setWorkspaceCookie(await cookies(), result.workspaceId);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard?joined=1");
}

export async function declineInvite(formData: FormData) {
  const { user } = await requireUser();
  const invite = await findInviteById(String(formData.get("invite_id") ?? ""));
  if (invite && invite.email === normalizeEmail(user.email) && !invite.accepted_at) {
    await getSupabaseServiceClient().from("workspace_invites").update({ revoked_at: new Date().toISOString() }).eq("id", invite.id);
  }
  revalidatePath("/dashboard", "layout");
  revalidatePath("/onboarding");
}
