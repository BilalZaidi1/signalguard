import { createHash, randomBytes } from "node:crypto";
import { emailText, escapeHtml, isEmailConfigured, renderEmail, sendEmail } from "@/lib/email";
import { getSupabaseServiceClient } from "@/lib/supabase";

export const INVITE_TTL_DAYS = 7;

export interface InviteRecord {
  id: string;
  workspace_id: string;
  workspace_name: string;
  email: string;
  role_id: string;
  role_name: string;
  role_description: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
}

export type InviteLookup =
  | { status: "valid"; invite: InviteRecord }
  | { status: "expired" | "used" | "revoked"; invite: InviteRecord }
  | { status: "missing" };

const INVITE_COLUMNS = "id, workspace_id, email, role_id, expires_at, accepted_at, revoked_at, workspaces(name), workspace_roles(name, description)";

type One<T> = T | T[] | null;
type InviteRow = Omit<InviteRecord, "workspace_name" | "role_name" | "role_description"> & {
  workspaces: One<{ name: string }>;
  workspace_roles: One<{ name: string; description: string }>;
};

const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

function toRecord(row: InviteRow): InviteRecord {
  const ws = first(row.workspaces);
  const role = first(row.workspace_roles);
  const { workspaces: _ws, workspace_roles: _role, ...rest } = row;
  return { ...rest, workspace_name: ws?.name ?? "a workspace", role_name: role?.name ?? "Member", role_description: role?.description ?? "" };
}

function appBase(): string {
  return process.env.NEXT_PUBLIC_APP_URL || "https://signalguard.dev";
}

export function normalizeEmail(value: unknown): string | null {
  const email = String(value ?? "").trim().toLowerCase();
  return /^[^\s@<>"']{1,64}@[^\s@<>"']+\.[a-z]{2,63}$/.test(email) && email.length <= 254 ? email : null;
}

export function hashInviteToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** The raw token only ever lives in the invite link; the database keeps its hash. */
export function newInviteToken(): { raw: string; hash: string } {
  const raw = randomBytes(24).toString("base64url");
  return { raw, hash: hashInviteToken(raw) };
}

export function inviteUrl(raw: string): string {
  return `${appBase()}/invite/${raw}`;
}

export function inviteExpiry(from = new Date()): string {
  return new Date(from.getTime() + INVITE_TTL_DAYS * 864e5).toISOString();
}

export async function findInviteByToken(raw: string): Promise<InviteLookup> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(raw)) return { status: "missing" };
  const { data } = await getSupabaseServiceClient()
    .from("workspace_invites")
    .select(INVITE_COLUMNS)
    .eq("token_hash", hashInviteToken(raw))
    .maybeSingle();
  if (!data) return { status: "missing" };
  const invite = toRecord(data as unknown as InviteRow);
  if (invite.accepted_at) return { status: "used", invite };
  if (invite.revoked_at) return { status: "revoked", invite };
  if (new Date(invite.expires_at).getTime() <= Date.now()) return { status: "expired", invite };
  return { status: "valid", invite };
}

/** Open invites addressed to this email, for workspaces the user isn't already in. */
export async function pendingInvitesForEmail(email: string | null | undefined, excludeWorkspaceIds: string[] = []): Promise<InviteRecord[]> {
  const normalized = normalizeEmail(email);
  if (!normalized) return [];
  const { data } = await getSupabaseServiceClient()
    .from("workspace_invites")
    .select(INVITE_COLUMNS)
    .eq("email", normalized)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(10);
  const seen = new Set(excludeWorkspaceIds);
  const out: InviteRecord[] = [];
  for (const row of (data ?? []) as unknown as InviteRow[]) {
    const invite = toRecord(row);
    if (seen.has(invite.workspace_id)) continue;
    seen.add(invite.workspace_id);
    out.push(invite);
  }
  return out;
}

export async function findInviteById(id: string): Promise<InviteRecord | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await getSupabaseServiceClient().from("workspace_invites").select(INVITE_COLUMNS).eq("id", id).maybeSingle();
  return data ? toRecord(data as unknown as InviteRow) : null;
}

/**
 * Adds the signed-in user to the invite's workspace. The invite must be open and addressed to the
 * email they signed in with, so a forwarded link can't be used by someone else.
 */
export async function acceptInvite(
  invite: InviteRecord,
  user: { id: string; email?: string | null }
): Promise<{ ok: true; workspaceId: string } | { ok: false; message: string }> {
  if (invite.accepted_at || invite.revoked_at || new Date(invite.expires_at).getTime() <= Date.now()) {
    return { ok: false, message: "This invite is no longer valid. Ask for a new one." };
  }
  if (normalizeEmail(user.email) !== invite.email) {
    return { ok: false, message: `This invite is for ${invite.email}. Sign in with that address to accept it.` };
  }
  const service = getSupabaseServiceClient();
  const { data: existing } = await service
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", invite.workspace_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!existing) {
    const { error } = await service
      .from("workspace_members")
      .insert({ workspace_id: invite.workspace_id, user_id: user.id, role: "member", role_id: invite.role_id });
    if (error && !error.message.includes("duplicate key")) {
      return {
        ok: false,
        message: error.message.includes("PLAN_SEAT_LIMIT_REACHED")
          ? `${invite.workspace_name} has no free seats. Ask an owner to upgrade or remove someone, then try again.`
          : "We couldn't add you to the workspace. Try again.",
      };
    }
  }
  await service
    .from("workspace_invites")
    .update({ accepted_at: new Date().toISOString(), accepted_by: user.id })
    .eq("id", invite.id)
    .is("accepted_at", null);
  return { ok: true, workspaceId: invite.workspace_id };
}

export async function sendInviteEmail(input: { to: string; workspaceName: string; inviterEmail: string | null; roleName: string; link: string }) {
  if (!isEmailConfigured()) return { ok: false as const, error: "Email delivery isn't set up." };
  const who = input.inviterEmail ? escapeHtml(input.inviterEmail) : "A teammate";
  const ws = escapeHtml(input.workspaceName);
  const { html, text } = renderEmail({
    preheader: `${input.inviterEmail ?? "A teammate"} invited you to ${input.workspaceName} on SignalGuard.`,
    eyebrow: "Team invite",
    eyebrowColor: "#3d6b51",
    title: `Join ${input.workspaceName} on SignalGuard`,
    body:
      emailText.p(`${who} invited you to join <strong>${ws}</strong> with the <strong>${escapeHtml(input.roleName)}</strong> role.`) +
      emailText.p("SignalGuard checks that ad pixels and analytics fire correctly and respect cookie consent, and alerts the team when a checkout stops tracking."),
    ctaLabel: "Accept invite",
    ctaUrl: input.link,
    linkFallback: true,
    footer: `This invite expires in ${INVITE_TTL_DAYS} days and only works for ${input.to}. If you weren't expecting it, you can ignore this email.`,
  });
  return sendEmail({ to: [input.to], subject: `Join ${input.workspaceName} on SignalGuard`, html, text });
}
