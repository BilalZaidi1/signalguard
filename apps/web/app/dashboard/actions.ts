"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import {
  ALLOWLIST_HEADER_NAME,
  JourneyDraftSchema,
  PLAN_LIMITS,
  PROXY_REGIONS,
  SCHEDULE_PRESETS,
  allowlistUserAgent,
  deniedMessage,
  normalizeHostname,
  type Permission,
  urlBelongsToDomain,
} from "@signalguard/core";
import { dispatchSlackWebhook } from "@/lib/alerts";
import { track } from "@/lib/analytics";
import { BRAND_LOGO_BUCKET, BRAND_LOGO_MAX_BYTES, brandLogoPath, sniffLogoType } from "@/lib/brand-logo";
import { decryptSecret, encryptSecret, generateDeployWebhookToken, hashStatusPasscode } from "@/lib/crypto";
import { emailText, escapeHtml, isEmailConfigured, renderEmail, sendEmail } from "@/lib/email";
import { changeSubscriptionPrice, checkoutPriceIds, createPaddlePortalUrl, tierForPriceId } from "@/lib/paddle";
import { INTERVAL_LABELS, type BillingInterval } from "@/lib/plan-features";
import { enforcePublicIpRateLimit } from "@/lib/security";
import { startJourneyRuns } from "@/lib/journey-runs";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { contextWith, getWorkspaceContext, requireUser, WORKSPACE_COOKIE } from "@/lib/workspace";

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

/** Permission and membership checks (with the user's own client) before any service-role write. */
async function requireDomainInWorkspace(domainId: string, permission: Permission) {
  const ctx = await getWorkspaceContext();
  if (!ctx.can(permission)) throw new Error(deniedMessage(permission));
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
  await track("workspace_created", { workspaceId: data.id });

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
  const { ctx, error: denied } = await contextWith("domains.manage");
  if (denied) return { ok: false, message: denied };
  const hostname = normalizeHostname(String(formData.get("hostname") ?? ""));
  if (!hostname) return { ok: false, message: "Enter a valid public domain, like shop.example.com." };
  const { error } = await ctx.supabase.from("domains").insert({ workspace_id: ctx.workspace.id, hostname });
  if (error) return { ok: false, message: friendlyDbError(error.message) };
  await track("domain_added", { workspaceId: ctx.workspace.id, properties: { plan: ctx.workspace.plan_tier } });
  (await cookies()).delete("sg_add_domain");
  revalidatePath("/dashboard");
  return { ok: true, message: `${hostname} added. Open it to build its checkout journey.` };
}

/**
 * For a scan that landed on another host (a country store): returns that host's domain in
 * this workspace, adding it first when needed, so the planned journey can be built there.
 */
export async function openDomainForPlan(hostnameInput: string): Promise<{ ok: boolean; message: string; domainId?: string }> {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("journeys.manage")) return { ok: false, message: deniedMessage("journeys.manage") };
  const hostname = normalizeHostname(hostnameInput);
  if (!hostname) return { ok: false, message: "That isn't a valid public domain." };
  const { data: existing } = await ctx.supabase.from("domains").select("id").eq("workspace_id", ctx.workspace.id).eq("hostname", hostname).maybeSingle();
  if (existing) return { ok: true, message: "", domainId: existing.id };
  if (!ctx.can("domains.manage")) return { ok: false, message: deniedMessage("domains.manage") };
  const { data, error } = await ctx.supabase.from("domains").insert({ workspace_id: ctx.workspace.id, hostname }).select("id").single();
  if (error || !data) return { ok: false, message: friendlyDbError(error?.message ?? "") };
  await track("domain_added", { workspaceId: ctx.workspace.id, properties: { plan: ctx.workspace.plan_tier, source: "scan_redirect" } });
  revalidatePath("/dashboard");
  return { ok: true, message: `${hostname} added.`, domainId: data.id };
}

export async function deleteDomain(formData: FormData) {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("domains.delete")) throw new Error(deniedMessage("domains.delete"));
  await ctx.supabase.from("domains").delete().eq("id", String(formData.get("domain_id"))).eq("workspace_id", ctx.workspace.id);
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function setJourneyActive(formData: FormData) {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("journeys.manage")) throw new Error(deniedMessage("journeys.manage"));
  const journeyId = String(formData.get("journey_id"));
  const active = formData.get("active") === "true";
  await ctx.supabase
    .from("journeys")
    .update({ is_active: active, paused_by_plan: false, updated_at: new Date().toISOString() })
    .eq("id", journeyId)
    .eq("workspace_id", ctx.workspace.id);
  revalidatePath("/dashboard", "layout");
}

export async function updateIncidentStatus(formData: FormData) {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("incidents.manage")) throw new Error(deniedMessage("incidents.manage"));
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
  const { ctx, error: denied } = await contextWith("workspace.manage");
  if (denied) return { ok: false, message: denied };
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
  const { error } = await getSupabaseServiceClient()
    .from("workspaces")
    .update({ name, digest_timezone: timezone, digest_day_hour: dayHour, updated_at: new Date().toISOString() })
    .eq("id", ctx.workspace.id);
  if (error) return { ok: false, message: "Could not save the settings." };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Settings saved." };
}

export async function saveSlackWebhook(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error: denied } = await contextWith("alerts.manage");
  if (denied) return { ok: false, message: denied };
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
  const { workspace, domain } = await requireDomainInWorkspace(String(formData.get("domain_id")), "domains.manage");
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
  const { workspace, domain } = await requireDomainInWorkspace(String(formData.get("domain_id")), "status_pages.manage");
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

  const patch: Record<string, unknown> = { public_status_enabled: enabled, public_status_slug: enabled ? slug : null, status_paused_by_plan: false };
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
  const { ctx, error: denied } = await contextWith("journeys.manage");
  if (denied) return { ok: false, message: denied };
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
  await track("journey_baseline_locked", {
    workspaceId: ctx.workspace.id,
    properties: { steps: d.steps.length, checks: d.assertions.length, schedule: d.schedule_preset },
  });
  revalidatePath(`/dashboard/domains/${domain.id}`);
  return { ok: true, message: "Journey saved. It runs on its next scheduled slot." };
}

/* ---------- Journeys: edit, delete, run now ---------- */

const MANUAL_RUNS_PER_DAY = 20;

export async function updateJourney(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error: denied } = await contextWith("journeys.manage");
  if (denied) return { ok: false, message: denied };
  const journeyId = String(formData.get("journey_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const startUrl = String(formData.get("start_url") ?? "").trim();
  const schedule = String(formData.get("schedule_preset") ?? "");
  const region = String(formData.get("proxy_region") ?? "");

  if (name.length < 2 || name.length > 80) return { ok: false, message: "Name must be 2–80 characters." };
  if (!(SCHEDULE_PRESETS as readonly string[]).includes(schedule)) return { ok: false, message: "Pick a schedule." };
  if (!(PROXY_REGIONS as readonly string[]).includes(region)) return { ok: false, message: "Pick a region." };

  const { data: journey } = await ctx.supabase
    .from("journeys")
    .select("id, domain_id, domains(hostname)")
    .eq("id", journeyId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!journey) return { ok: false, message: "Journey not found." };
  const hostname = (journey.domains as unknown as { hostname: string } | null)?.hostname ?? "";
  if (!urlBelongsToDomain(startUrl, hostname)) return { ok: false, message: `The start URL must be on ${hostname}.` };

  const { error } = await ctx.supabase
    .from("journeys")
    .update({ name, start_url: startUrl, schedule_preset: schedule, proxy_region: region, updated_at: new Date().toISOString() })
    .eq("id", journey.id)
    .eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, message: friendlyDbError(error.message) };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Saved. Schedule changes apply from the next run." };
}

export async function deleteJourney(formData: FormData) {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("journeys.manage")) throw new Error(deniedMessage("journeys.manage"));
  const journeyId = String(formData.get("journey_id") ?? "");
  const { data: journey } = await ctx.supabase
    .from("journeys")
    .select("id, domain_id")
    .eq("id", journeyId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!journey) redirect("/dashboard");
  await ctx.supabase.from("journeys").delete().eq("id", journey.id).eq("workspace_id", ctx.workspace.id);
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/domains/${journey.domain_id}`);
}

export async function runJourneyNow(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error: denied } = await contextWith("journeys.run");
  if (denied) return { ok: false, message: denied };
  const journeyId = String(formData.get("journey_id") ?? "");

  if (PLAN_LIMITS[ctx.workspace.plan_tier].activeJourneys === 0) {
    return { ok: false, message: "Running journeys needs a paid plan." };
  }
  if (ctx.workspace.billing_status === "paused" || ctx.workspace.billing_status === "canceled") {
    return { ok: false, message: "Your subscription is inactive. Update billing to run journeys." };
  }

  // Membership check with the user's own client before any service-role read or write.
  const { data: owned } = await ctx.supabase
    .from("journeys")
    .select("id")
    .eq("id", journeyId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!owned) return { ok: false, message: "Journey not found." };

  const service = getSupabaseServiceClient();
  const { data: journey } = await service
    .from("journeys")
    .select(
      "id, start_url, proxy_region, steps_json, baseline_assertions, domains(id, workspace_id, is_paused_by_plan, custom_user_agent, custom_header_key, custom_header_val_enc)"
    )
    .eq("id", owned.id)
    .single();
  const domain = journey?.domains as unknown as {
    id: string;
    workspace_id: string;
    is_paused_by_plan: boolean;
    custom_user_agent: string | null;
    custom_header_key: string | null;
    custom_header_val_enc: string | null;
  } | null;
  if (!journey || !domain) return { ok: false, message: "Journey not found." };
  if (domain.is_paused_by_plan) return { ok: false, message: "This domain is paused: it's over your plan's domain limit." };

  const tenMinutesAgo = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count: inFlight } = await service
    .from("audit_runs")
    .select("id", { count: "exact", head: true })
    .eq("journey_id", journey.id)
    .in("status", ["queued", "running"])
    .gte("created_at", tenMinutesAgo);
  if ((inFlight ?? 0) > 0) {
    return { ok: false, message: "A run of this journey is already in progress. Results usually take about a minute." };
  }

  const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count: today } = await service
    .from("audit_runs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id)
    .eq("run_type", "manual")
    .not("journey_id", "is", null)
    .gte("created_at", dayAgo);
  if ((today ?? 0) >= MANUAL_RUNS_PER_DAY) {
    return { ok: false, message: `You've used today's ${MANUAL_RUNS_PER_DAY} on-demand runs. Scheduled runs continue as normal.` };
  }

  const started = await startJourneyRuns(service, domain, [journey], "manual");
  if (started.runIds.length === 0) {
    console.error("[runJourneyNow] could not queue", journey.id, started.error);
    return { ok: false, message: "Couldn't start the run right now. Try again in a minute." };
  }
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Run started. Results usually arrive in about a minute.", secret: started.runIds[0] };
}

/* ---------- Alerts: email toggle and test alerts ---------- */

export async function setEmailAlerts(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error: denied } = await contextWith("alerts.manage");
  if (denied) return { ok: false, message: denied };
  const enabled = formData.get("email_alerts_enabled") === "on";
  const { error } = await getSupabaseServiceClient()
    .from("workspaces")
    .update({ email_alerts_enabled: enabled, updated_at: new Date().toISOString() })
    .eq("id", ctx.workspace.id);
  if (error) return { ok: false, message: "Could not save the setting." };
  revalidatePath("/dashboard/settings");
  return { ok: true, message: enabled ? "Email alerts are on." : "Email alerts are off. Slack alerts and the weekly digest still go out." };
}

export async function sendTestAlert(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error: denied } = await contextWith("alerts.manage");
  if (denied) return { ok: false, message: denied };
  const channel = String(formData.get("channel") ?? "");
  const limit = await enforcePublicIpRateLimit(`test-alert:${ctx.workspace.id}`, 6);
  if (!limit.allowed) return { ok: false, message: "That's a lot of test alerts. Try again in a few minutes." };

  const appBase = process.env.NEXT_PUBLIC_APP_URL || "https://signalguard.dev";
  const alert = {
    type: "opened" as const,
    severity: "warning" as const,
    hostname: "Test alert",
    journeyName: ctx.workspace.name,
    categoryLabel: "test",
    executiveImpact: "This is a test from SignalGuard. Real alerts arrive here when a journey fails twice in a row, with the impact, the root cause and a fix ticket.",
    remediationSteps: [],
    incidentUrl: `${appBase}/dashboard/incidents`,
  };

  if (channel === "slack") {
    if (!ctx.workspace.slack_webhook_url_enc) return { ok: false, message: "Connect Slack first." };
    let url: string;
    try {
      url = decryptSecret(ctx.workspace.slack_webhook_url_enc);
    } catch {
      return { ok: false, message: "The saved Slack webhook can't be read. Paste it again." };
    }
    const ok = await dispatchSlackWebhook(url, alert);
    return ok
      ? { ok: true, message: "Test alert sent to Slack." }
      : { ok: false, message: "Slack didn't accept the message. Check the webhook URL is still active." };
  }

  if (channel === "email") {
    if (!isEmailConfigured()) return { ok: false, message: "Email delivery isn't set up on this deployment yet." };
    if (!ctx.user.email) return { ok: false, message: "Your account has no email address." };
    const email = renderEmail({
      preheader: "If you can read this, SignalGuard alerts reach this inbox.",
      eyebrow: "Test alert",
      eyebrowColor: "#b88a00",
      title: "Alerts reach this inbox",
      body: emailText.p(escapeHtml(alert.executiveImpact)),
      ctaLabel: "Open SignalGuard",
      ctaUrl: `${appBase}/dashboard`,
      footer: `Sent because someone in ${ctx.workspace.name} pressed Send test alert in Settings.`,
    });
    const res = await sendEmail({ to: [ctx.user.email], subject: "[SignalGuard] Test alert", html: email.html, text: email.text });
    return res.ok ? { ok: true, message: `Test email sent to ${ctx.user.email}.` } : { ok: false, message: res.error ?? "The email couldn't be sent." };
  }
  return { ok: false, message: "Unknown channel." };
}

/* ---------- Billing self-service ---------- */

export async function openBillingPortal() {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("billing.manage")) redirect("/dashboard/billing?portal=denied");
  const { data } = await getSupabaseServiceClient()
    .from("workspaces")
    .select("paddle_customer_id, paddle_subscription_id")
    .eq("id", ctx.workspace.id)
    .single();
  if (!data?.paddle_customer_id) redirect("/dashboard/billing?portal=none");
  const url = await createPaddlePortalUrl(data.paddle_customer_id, data.paddle_subscription_id);
  if (!url) redirect("/dashboard/billing?portal=error");
  redirect(url);
}

/**
 * Moves the workspace's existing Paddle subscription to another plan or billing period.
 * Subscribers never get a second checkout: that would bill them for two subscriptions.
 */
export async function changePlan(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error: denied } = await contextWith("billing.manage");
  if (denied) return { ok: false, message: denied };

  const priceId = String(formData.get("price_id") ?? "");
  const offered = Object.values(checkoutPriceIds()).flatMap((prices) => Object.entries(prices) as [BillingInterval, string | undefined][]);
  const interval = offered.find(([, id]) => id && id === priceId)?.[0];
  const tier = tierForPriceId(priceId);
  if (!interval || !tier) return { ok: false, message: "That plan isn't available." };

  const { data } = await getSupabaseServiceClient()
    .from("workspaces")
    .select("paddle_subscription_id, billing_status, plan_tier, billing_interval")
    .eq("id", ctx.workspace.id)
    .single();
  if (!data?.paddle_subscription_id || data.billing_status === "canceled" || data.billing_status === "paused") {
    return { ok: false, message: "There's no active subscription to change. Choose a plan to subscribe." };
  }
  if (data.billing_status === "past_due") {
    return { ok: false, message: "Your last payment failed. Update your card under Manage subscription first." };
  }
  if (data.plan_tier === tier && (data.billing_interval ?? "month") === interval) {
    return { ok: false, message: "You're already on this plan." };
  }

  const limit = await enforcePublicIpRateLimit(`plan-change:${ctx.workspace.id}`, 10);
  if (!limit.allowed) return { ok: false, message: "Too many plan changes in an hour. Try again later." };

  const result = await changeSubscriptionPrice(data.paddle_subscription_id, priceId);
  if (!result.ok) return result;
  revalidatePath("/dashboard/billing");
  return { ok: true, message: `Switching to ${PLAN_LIMITS[tier].label}, billed ${INTERVAL_LABELS[interval]}. Paddle confirms it within a minute.` };
}

/* ---------- Bot protection: allowlisting values per domain ---------- */

export async function generateBotAllowlist(_: ActionState, formData: FormData): Promise<ActionState> {
  const { workspace, domain } = await requireDomainInWorkspace(String(formData.get("domain_id") ?? ""), "domains.manage");
  if (PLAN_LIMITS[workspace.plan_tier].activeJourneys === 0) return { ok: false, message: "Allowlisting is part of the paid plans." };
  const secret = randomBytes(24).toString("hex");
  const uaToken = randomBytes(4).toString("hex");
  const { error } = await getSupabaseServiceClient()
    .from("domains")
    .update({
      custom_user_agent: allowlistUserAgent(uaToken),
      custom_header_key: ALLOWLIST_HEADER_NAME,
      custom_header_val_enc: encryptSecret(secret),
    })
    .eq("id", domain.id);
  if (error) return { ok: false, message: "Could not save the allowlisting values." };
  revalidatePath(`/dashboard/domains/${domain.id}`);
  return { ok: true, message: "New values saved. Copy the header value now: it won't be shown again.", secret };
}

export async function clearBotAllowlist(formData: FormData) {
  const { domain } = await requireDomainInWorkspace(String(formData.get("domain_id") ?? ""), "domains.manage");
  await getSupabaseServiceClient()
    .from("domains")
    .update({ custom_user_agent: null, custom_header_key: null, custom_header_val_enc: null })
    .eq("id", domain.id);
  revalidatePath(`/dashboard/domains/${domain.id}`);
}

/* ---------- Agency logo ---------- */

export async function uploadBrandLogo(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, error: denied } = await contextWith("workspace.manage");
  if (denied) return { ok: false, message: denied };
  if (!PLAN_LIMITS[ctx.workspace.plan_tier].statusPages) return { ok: false, message: "Your logo on status pages and digests is on the Agency and Scale plans." };
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose an image file." };
  if (file.size > BRAND_LOGO_MAX_BYTES) return { ok: false, message: "Upload a logo under 512 KB." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffLogoType(bytes);
  if (!type) return { ok: false, message: "Upload a PNG, JPEG or WebP image." };

  const service = getSupabaseServiceClient();
  const path = `${ctx.workspace.id}/${randomBytes(8).toString("hex")}.${type.ext}`;
  const { error: uploadError } = await service.storage
    .from(BRAND_LOGO_BUCKET)
    .upload(path, bytes, { contentType: type.contentType, cacheControl: "31536000", upsert: false });
  if (uploadError) return { ok: false, message: "The logo couldn't be uploaded. Try again." };

  const url = service.storage.from(BRAND_LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
  const { error } = await service
    .from("workspaces")
    .update({ brand_logo_url: url, updated_at: new Date().toISOString() })
    .eq("id", ctx.workspace.id);
  if (error) {
    await service.storage.from(BRAND_LOGO_BUCKET).remove([path]);
    return { ok: false, message: "Could not save the logo." };
  }
  const oldPath = brandLogoPath(ctx.workspace.brand_logo_url);
  if (oldPath && oldPath !== path) await service.storage.from(BRAND_LOGO_BUCKET).remove([oldPath]);
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Logo updated. It now shows on your client status pages and in the weekly digest." };
}

export async function removeBrandLogo() {
  const ctx = await getWorkspaceContext();
  if (!ctx.can("workspace.manage")) throw new Error(deniedMessage("workspace.manage"));
  const service = getSupabaseServiceClient();
  await service.from("workspaces").update({ brand_logo_url: null, updated_at: new Date().toISOString() }).eq("id", ctx.workspace.id);
  const oldPath = brandLogoPath(ctx.workspace.brand_logo_url);
  if (oldPath) await service.storage.from(BRAND_LOGO_BUCKET).remove([oldPath]);
  revalidatePath("/dashboard", "layout");
}
