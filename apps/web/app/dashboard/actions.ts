"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { JourneyDraftSchema, normalizeHostname, PLAN_LIMITS, urlBelongsToDomain } from "@signalguard/core";
import { encryptSecret, generateDeployWebhookToken, hashStatusPasscode } from "@/lib/crypto";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { getWorkspaceContext, requireUser, WORKSPACE_COOKIE } from "@/lib/workspace";

export interface ActionState {
  ok: boolean;
  message: string;
  secret?: string;
}

const LIMIT_MESSAGES: Record<string, string> = {
  PLAN_DOMAIN_LIMIT_REACHED: "Your plan's domain limit is reached. Upgrade to monitor more domains.",
  PLAN_JOURNEY_LIMIT_REACHED: "Your plan's active journey limit is reached.",
};

function friendlyDbError(message: string): string {
  for (const [code, text] of Object.entries(LIMIT_MESSAGES)) if (message.includes(code)) return text;
  if (message.includes("duplicate key")) return "That domain is already in this workspace.";
  return "Something went wrong. Please try again.";
}

function slugify(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "workspace";
  return `${base}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Re-check membership with the user's own client before any service-role write. */
async function requireDomainInWorkspace(domainId: string) {
  const ctx = await getWorkspaceContext();
  const { data: domain } = await ctx.supabase
    .from("domains")
    .select("id, hostname, workspace_id")
    .eq("id", domainId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!domain) throw new Error("Domain not found");
  return { ...ctx, domain };
}

export async function createWorkspace(_: ActionState, formData: FormData): Promise<ActionState> {
  const { user } = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 60) return { ok: false, message: "Use 2–60 characters." };
  const timezone = String(formData.get("timezone") ?? "UTC").slice(0, 64);

  const { data, error } = await getSupabaseServiceClient()
    .from("workspaces")
    .insert({ name, slug: slugify(name), owner_user_id: user.id, digest_timezone: timezone || "UTC" })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: "Could not create the workspace." };

  (await cookies()).set(WORKSPACE_COOKIE, data.id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 31536000 });
  redirect("/dashboard");
}

export async function switchWorkspace(formData: FormData) {
  const ctx = await getWorkspaceContext();
  const id = String(formData.get("workspace_id") ?? "");
  if (ctx.workspaces.some((w) => w.id === id)) {
    (await cookies()).set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 31536000 });
  }
  redirect("/dashboard");
}

export async function addDomain(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  const hostname = normalizeHostname(String(formData.get("hostname") ?? ""));
  if (!hostname) return { ok: false, message: "Enter a valid public domain, like shop.example.com." };
  const { error } = await ctx.supabase.from("domains").insert({ workspace_id: ctx.workspace.id, hostname });
  if (error) return { ok: false, message: friendlyDbError(error.message) };
  revalidatePath("/dashboard");
  return { ok: true, message: `${hostname} added.` };
}

export async function deleteDomain(formData: FormData) {
  const ctx = await getWorkspaceContext();
  await ctx.supabase.from("domains").delete().eq("id", String(formData.get("domain_id"))).eq("workspace_id", ctx.workspace.id);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function setJourneyActive(formData: FormData) {
  const ctx = await getWorkspaceContext();
  const journeyId = String(formData.get("journey_id"));
  const active = formData.get("active") === "true";
  await ctx.supabase
    .from("journeys")
    .update({ is_active: active, updated_at: new Date().toISOString() })
    .eq("id", journeyId)
    .eq("workspace_id", ctx.workspace.id);
  revalidatePath("/dashboard", "layout");
}

export async function updateIncidentStatus(formData: FormData) {
  const ctx = await getWorkspaceContext();
  const id = String(formData.get("incident_id"));
  const action = String(formData.get("action"));
  const now = new Date();
  const patch =
    action === "resolve"
      ? { status: "resolved", resolved_at: now.toISOString(), muted_until: null }
      : action === "mute"
        ? { status: "muted", muted_until: new Date(now.getTime() + 7 * 864e5).toISOString() }
        : { status: "open", muted_until: null, resolved_at: null };
  await ctx.supabase
    .from("incidents")
    .update({ ...patch, updated_at: now.toISOString() })
    .eq("id", id)
    .eq("workspace_id", ctx.workspace.id);
  revalidatePath("/dashboard", "layout");
}

const DIGEST_DAY_HOUR = /^(SUN|MON|TUE|WED|THU|FRI|SAT)_(0\d|1\d|2[0-3])$/;

export async function updateWorkspaceSettings(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  const name = String(formData.get("name") ?? "").trim();
  const timezone = String(formData.get("digest_timezone") ?? "UTC");
  const dayHour = String(formData.get("digest_day_hour") ?? "MON_08");
  if (name.length < 2 || name.length > 60) return { ok: false, message: "Workspace name must be 2–60 characters." };
  if (!DIGEST_DAY_HOUR.test(dayHour)) return { ok: false, message: "Invalid digest time." };
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    return { ok: false, message: "Unknown time zone." };
  }
  const { error } = await ctx.supabase
    .from("workspaces")
    .update({ name, digest_timezone: timezone, digest_day_hour: dayHour, updated_at: new Date().toISOString() })
    .eq("id", ctx.workspace.id);
  if (error) return { ok: false, message: "Only the workspace owner can change settings." };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Settings saved." };
}

export async function saveSlackWebhook(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  if (!ctx.isOwner) return { ok: false, message: "Only the workspace owner can change alert destinations." };
  const url = String(formData.get("slack_webhook_url") ?? "").trim();
  if (url && !/^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+$/.test(url)) {
    return { ok: false, message: "Paste a Slack incoming webhook URL (https://hooks.slack.com/services/…)." };
  }
  const { error } = await getSupabaseServiceClient()
    .from("workspaces")
    .update({ slack_webhook_url_enc: url ? encryptSecret(url) : null, updated_at: new Date().toISOString() })
    .eq("id", ctx.workspace.id);
  if (error) return { ok: false, message: "Could not save the webhook." };
  revalidatePath("/dashboard/settings");
  return { ok: true, message: url ? "Slack connected." : "Slack disconnected." };
}

export async function generateDeployToken(_: ActionState, formData: FormData): Promise<ActionState> {
  const { workspace, domain } = await requireDomainInWorkspace(String(formData.get("domain_id")));
  if (!PLAN_LIMITS[workspace.plan_tier].deployWebhooks) {
    return { ok: false, message: "Deploy webhooks are on the Agency and Scale plans." };
  }
  const { rawToken, sha256Hash } = generateDeployWebhookToken();
  const { error } = await getSupabaseServiceClient()
    .from("domains")
    .update({ webhook_token_hash: sha256Hash })
    .eq("id", domain.id);
  if (error) return { ok: false, message: "Could not create a token." };
  return { ok: true, message: "Copy this token now. It won't be shown again.", secret: rawToken };
}

export async function updateStatusPage(_: ActionState, formData: FormData): Promise<ActionState> {
  const { workspace, domain } = await requireDomainInWorkspace(String(formData.get("domain_id")));
  if (!PLAN_LIMITS[workspace.plan_tier].statusPages) {
    return { ok: false, message: "Client status pages are on the Agency and Scale plans." };
  }
  const enabled = formData.get("enabled") === "on";
  const slug = String(formData.get("slug") ?? "").trim().toLowerCase();
  const passcode = String(formData.get("passcode") ?? "").trim();
  if (enabled && !/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) {
    return { ok: false, message: "Slug must be 3–40 lowercase letters, numbers or dashes." };
  }
  if (passcode && !/^\d{6}$/.test(passcode)) return { ok: false, message: "Passcode must be 6 digits." };

  const patch: Record<string, unknown> = { public_status_enabled: enabled, public_status_slug: enabled ? slug : null };
  if (formData.get("clear_passcode") === "on") patch.status_passcode_hash = null;
  else if (passcode) patch.status_passcode_hash = hashStatusPasscode(passcode);

  const { error } = await getSupabaseServiceClient().from("domains").update(patch).eq("id", domain.id);
  if (error) {
    return { ok: false, message: error.message.includes("duplicate") ? "That slug is already used in this workspace." : "Could not save." };
  }
  revalidatePath(`/dashboard/domains/${domain.id}`);
  return {
    ok: true,
    message: enabled ? `Live at /status/${workspace.slug}/${slug}` : "Status page disabled.",
  };
}

export async function saveJourney(draftJson: string): Promise<ActionState> {
  const ctx = await getWorkspaceContext();
  let raw: unknown;
  try {
    raw = JSON.parse(draftJson);
  } catch {
    return { ok: false, message: "Invalid journey data." };
  }
  const parsed = JourneyDraftSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Run calibration and keep at least one check before saving." };
  const d = parsed.data;

  const { data: domain } = await ctx.supabase
    .from("domains")
    .select("id, hostname")
    .eq("id", d.domain_id)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!domain) return { ok: false, message: "Domain not found." };
  if (!urlBelongsToDomain(d.start_url, domain.hostname)) {
    return { ok: false, message: `The start URL must be on ${domain.hostname}.` };
  }
  if (d.steps.some((s, i) => s.order !== i + 1)) return { ok: false, message: "Steps are out of order. Re-run calibration." };

  const { error } = await ctx.supabase.from("journeys").insert({
    workspace_id: ctx.workspace.id,
    domain_id: domain.id,
    name: d.name,
    start_url: d.start_url,
    proxy_region: d.proxy_region,
    schedule_preset: d.schedule_preset,
    steps_json: d.steps,
    baseline_assertions: d.assertions,
    is_active: true,
  });
  if (error) return { ok: false, message: friendlyDbError(error.message) };
  revalidatePath(`/dashboard/domains/${domain.id}`);
  return { ok: true, message: "Journey saved. It runs on its next scheduled slot." };
}
