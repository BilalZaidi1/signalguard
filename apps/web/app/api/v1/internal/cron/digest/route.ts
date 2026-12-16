import { NextRequest, NextResponse } from "next/server";
import { isDigestDue, type DigestStats } from "@signalguard/core";
import { isAuthorizedCronRequest } from "@/lib/cron";
import { decryptSecret } from "@/lib/crypto";
import { safeBrandLogoUrl } from "@/lib/brand-logo";
import { sendDigestEmail, sendDigestSlack } from "@/lib/digest";
import { getSupabaseServiceClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const maxDuration = 60;

const RESEND_GUARD_MS = 6 * 24 * 60 * 60 * 1000;

interface WorkspaceRow {
  id: string;
  name: string;
  plan_tier: string;
  brand_logo_url: string | null;
  digest_timezone: string;
  digest_day_hour: string;
  slack_webhook_url_enc: string | null;
  last_digest_sent_at: string | null;
}

interface StatsRow {
  domains_monitored: number;
  domains_healthy: number;
  runs_executed: number;
  open_incidents: number;
  critical_leaks: number;
  incidents_resolved: number;
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });
  }

  const supabase = getSupabaseServiceClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://signalguard.dev";
  const now = new Date();

  const { data, error } = await supabase
    .from("workspaces")
    .select("id, name, plan_tier, brand_logo_url, digest_timezone, digest_day_hour, slack_webhook_url_enc, last_digest_sent_at")
    .neq("plan_tier", "free")
    .eq("billing_status", "active");
  if (error) {
    return NextResponse.json({ error: { code: "QUERY_FAILED", message: error.message } }, { status: 500 });
  }

  const due = ((data ?? []) as WorkspaceRow[]).filter(
    (w) =>
      isDigestDue(w.digest_day_hour, w.digest_timezone, now) &&
      (!w.last_digest_sent_at || now.getTime() - new Date(w.last_digest_sent_at).getTime() > RESEND_GUARD_MS)
  );

  let sent = 0;
  for (const w of due) {
    const [{ data: statsData }, { data: emailRows }] = await Promise.all([
      supabase.rpc("get_digest_stats", { p_workspace_id: w.id }),
      supabase.rpc("get_workspace_member_emails", { p_workspace_id: w.id }),
    ]);
    if (!statsData) continue;
    const s = statsData as StatsRow;
    const stats: DigestStats = {
      workspaceName: w.name,
      domainsMonitored: s.domains_monitored,
      domainsHealthy: s.domains_healthy,
      runsExecuted: s.runs_executed,
      openIncidents: s.open_incidents,
      incidentsResolved: s.incidents_resolved,
      criticalLeaks: s.critical_leaks,
    };
    if (stats.domainsMonitored === 0) continue;

    const dashboardUrl = `${appUrl}/dashboard`;
    // The agency logo is part of Agency and Scale branding.
    const logoUrl = w.plan_tier === "agency" || w.plan_tier === "scale" ? safeBrandLogoUrl(w.brand_logo_url) : null;
    const emails = ((emailRows ?? []) as { email: string }[]).map((r) => r.email);
    let slackOk = false;
    if (w.slack_webhook_url_enc) {
      try {
        slackOk = await sendDigestSlack(decryptSecret(w.slack_webhook_url_enc), stats, dashboardUrl, logoUrl);
      } catch {
        slackOk = false;
      }
    }
    const emailOk = await sendDigestEmail(emails, stats, dashboardUrl, logoUrl);

    if (slackOk || emailOk) {
      await supabase.from("workspaces").update({ last_digest_sent_at: now.toISOString() }).eq("id", w.id);
      sent++;
    }
  }

  return NextResponse.json({ candidates: due.length, sent });
}
