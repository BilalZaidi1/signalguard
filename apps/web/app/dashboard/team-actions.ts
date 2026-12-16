"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PLAN_LIMITS } from "@signalguard/core";
import {
  acceptInvite,
  findInviteById,
  findInviteByToken,
  inviteExpiry,
  inviteUrl,
  newInviteToken,
  normalizeEmail,
  sendInviteEmail,
  type InviteRole,
} from "@/lib/invites";
import { isEmailConfigured } from "@/lib/email";
import { enforcePublicIpRateLimit } from "@/lib/security";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { getWorkspaceContext, requireUser, WORKSPACE_COOKIE } from "@/lib/workspace";
import type { ActionState } from "./actions";

interface MemberRow {
  user_id: string;
  email: string | null;
  role: "owner" | "admin" | "member";
  joined_at: string;
}

async function listMembers(workspaceId: string): Promise<MemberRow[]> {
  const { data } = await getSupabaseServiceClient().rpc("get_workspace_members", { p_workspace_id: workspaceId });
  return (data ?? []) as MemberRow[];
}

async function requireManager() {
  const ctx = await getWorkspaceContext();
  if (!ctx.canManage) throw new Error("Only owners and admins can manage the team.");
  return ctx;
}

function setWorkspaceCookie(store: Awaited<ReturnType<typeof cookies>>, id: string) {
  store.set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 31536000 });
}

export async function inviteMember(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.canManage) return { ok: false, message: "Only owners and admins can invite people." };
  const seats = PLAN_LIMITS[ctx.workspace.plan_tier].seats;
  if (seats <= 1) return { ok: false, message: "Team members are on the Agency and Scale plans." };

  const email = normalizeEmail(formData.get("email"));
  if (!email) return { ok: false, message: "Enter a valid email address." };
  const role: InviteRole = formData.get("role") === "admin" ? "admin" : "member";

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
    role,
    token_hash: hash,
    invited_by: ctx.user.id,
    expires_at: inviteExpiry(),
  });
  if (error) return { ok: false, message: "Could not create the invite. Try again." };

  const link = inviteUrl(raw);
  const sent = isEmailConfigured()
    ? await sendInviteEmail({ to: email, workspaceName: ctx.workspace.name, inviterEmail: ctx.user.email ?? null, role, link })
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

/** A fresh link (the old one stops working) with a new 7-day expiry, emailed again when email is set up. */
export async function renewInvite(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.canManage) return { ok: false, message: "Only owners and admins can manage invites." };
  const invite = await findInviteById(String(formData.get("invite_id") ?? ""));
  if (!invite || invite.workspace_id !== ctx.workspace.id || invite.accepted_at || invite.revoked_at) {
    return { ok: false, message: "That invite is no longer open." };
  }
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
    ? await sendInviteEmail({ to: invite.email, workspaceName: ctx.workspace.name, inviterEmail: ctx.user.email ?? null, role: invite.role, link })
    : null;
  revalidatePath("/dashboard/team");
  return { ok: true, message: sent?.ok ? `New invite emailed to ${invite.email}.` : "New link ready. The old one no longer works.", secret: link };
}

export async function revokeInvite(formData: FormData) {
  const ctx = await requireManager();
  await getSupabaseServiceClient()
    .from("workspace_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", String(formData.get("invite_id") ?? ""))
    .eq("workspace_id", ctx.workspace.id)
    .is("accepted_at", null);
  revalidatePath("/dashboard/team");
}

export async function changeMemberRole(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.canManage) return { ok: false, message: "Only owners and admins can change roles." };
  const userId = String(formData.get("user_id") ?? "");
  const role = String(formData.get("role") ?? "");
  if (role !== "admin" && role !== "member") return { ok: false, message: "Choose Admin or Member." };
  if (userId === ctx.user.id) return { ok: false, message: "You can't change your own role. Ask the owner or another admin." };
  const target = (await listMembers(ctx.workspace.id)).find((m) => m.user_id === userId);
  if (!target) return { ok: false, message: "That person isn't in this workspace." };
  if (target.role === "owner") return { ok: false, message: "The owner's role changes only by transferring ownership." };
  const { error } = await getSupabaseServiceClient()
    .from("workspace_members")
    .update({ role })
    .eq("workspace_id", ctx.workspace.id)
    .eq("user_id", userId);
  if (error) return { ok: false, message: "Could not change the role." };
  revalidatePath("/dashboard/team");
  return { ok: true, message: `${target.email ?? "Member"} is now ${role === "admin" ? "an admin" : "a member"}.` };
}

export async function removeMember(formData: FormData) {
  const ctx = await requireManager();
  const userId = String(formData.get("user_id") ?? "");
  if (userId === ctx.user.id) throw new Error("Use Leave workspace to remove yourself.");
  const target = (await listMembers(ctx.workspace.id)).find((m) => m.user_id === userId);
  if (!target || target.role === "owner") throw new Error("The owner can't be removed.");
  await getSupabaseServiceClient().from("workspace_members").delete().eq("workspace_id", ctx.workspace.id).eq("user_id", userId);
  revalidatePath("/dashboard/team");
}

export async function leaveWorkspace() {
  const ctx = await getWorkspaceContext();
  if (ctx.isOwner) redirect("/dashboard/team?leave=owner");
  await getSupabaseServiceClient().from("workspace_members").delete().eq("workspace_id", ctx.workspace.id).eq("user_id", ctx.user.id);
  (await cookies()).delete(WORKSPACE_COOKIE);
  redirect("/dashboard");
}

/** The new owner gets billing; the previous owner stays on as an admin. */
export async function transferOwnership(formData: FormData) {
  const ctx = await getWorkspaceContext();
  if (!ctx.isOwner) throw new Error("Only the owner can transfer ownership.");
  const userId = String(formData.get("user_id") ?? "");
  const target = (await listMembers(ctx.workspace.id)).find((m) => m.user_id === userId);
  if (!target || target.role === "owner") throw new Error("Choose another member of this workspace.");
  const service = getSupabaseServiceClient();
  const { error } = await service.from("workspaces").update({ owner_user_id: userId, updated_at: new Date().toISOString() }).eq("id", ctx.workspace.id);
  if (error) throw new Error("Could not transfer ownership.");
  await service.from("workspace_members").update({ role: "owner" }).eq("workspace_id", ctx.workspace.id).eq("user_id", userId);
  await service.from("workspace_members").update({ role: "admin" }).eq("workspace_id", ctx.workspace.id).eq("user_id", ctx.user.id);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/team?transferred=1");
}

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
