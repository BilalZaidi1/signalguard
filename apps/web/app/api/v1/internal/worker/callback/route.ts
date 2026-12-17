import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { inferStoreRegion, type AssertionViolation } from "@signalguard/core";
import { track } from "@/lib/analytics";
import { decryptSecret } from "@/lib/crypto";
import { processJourneyIncidentLifecycle } from "@/lib/incident-processor";
import { verifyWorkerCallbackSignature } from "@/lib/security";
import { getSupabaseServiceClient } from "@/lib/supabase";

export const runtime = "nodejs";
// Confirmed failures run AI triage and send alerts before answering.
export const maxDuration = 60;

const CallbackSchema = z.object({
  run_id: z.string().uuid(),
  status: z.enum([
    "passed",
    "warning",
    "failed",
    "waf_blocked",
    "blocked_oos",
    "transient_recovered",
    "error",
  ]),
  health_score: z.number().int().min(0).max(100),
  cmp_detected: z.string().nullable(),
  duration_ms: z.number().int().nonnegative(),
  r2_artifact_key: z.string().nullish(),
  consent_results: z.record(z.unknown()),
  findings: z.array(z.unknown()).default([]),
  selector_heal_log: z.array(z.unknown()).optional().default([]),
  // Journey runs only (sent by the queue consumer).
  journey_id: z.string().uuid().nullish(),
  parent_run_id: z.string().uuid().nullish(),
  is_confirmation_retry: z.boolean().optional().default(false),
  awaiting_confirmation: z.boolean().optional().default(false),
  next_retry_run_id: z.string().uuid().nullish(),
  updated_steps: z.array(z.unknown()).nullish(),
});

/** Statuses that say something about tracking health (vs. the site blocking us or erroring). */
const VERDICT_STATUSES = new Set(["passed", "warning", "failed"]);

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const ts = req.headers.get("x-sg-timestamp");
  const sig = req.headers.get("x-sg-signature");

  if (!verifyWorkerCallbackSignature(rawBody, ts, sig)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Malformed JSON" }, { status: 400 });
  }
  const parsed = CallbackSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid callback payload", issues: parsed.error.issues }, { status: 422 });
  }

  const payload = parsed.data;
  const supabase = getSupabaseServiceClient();

  const { data: updated, error } = await supabase
    .from("audit_runs")
    .update({
      status: payload.status,
      health_score: payload.health_score,
      cmp_detected: payload.cmp_detected,
      duration_ms: payload.duration_ms,
      r2_artifact_key: payload.r2_artifact_key ?? null,
      consent_results: payload.consent_results,
      findings_json: payload.findings,
      selector_heal_log: payload.selector_heal_log,
      awaiting_confirmation: payload.awaiting_confirmation,
      ...(payload.parent_run_id ? { parent_run_id: payload.parent_run_id } : {}),
    })
    .eq("id", payload.run_id)
    .select("id, public_slug, domain_id, workspace_id, journey_id, target_url, proxy_region, run_type")
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: "Run record not found" }, { status: 404 });
  }

  // Run #1 failed: the worker re-runs it in 60 s under this id. Create the row now so the
  // retry's callback has somewhere to land (idempotent if the worker repeats the callback).
  if (payload.next_retry_run_id) {
    await supabase.from("audit_runs").upsert(
      {
        id: payload.next_retry_run_id,
        workspace_id: updated.workspace_id,
        domain_id: updated.domain_id,
        journey_id: updated.journey_id ?? payload.journey_id ?? null,
        parent_run_id: updated.id,
        target_url: updated.target_url,
        proxy_region: updated.proxy_region,
        run_type: "confirmation_retry",
        status: "queued",
      },
      { onConflict: "id", ignoreDuplicates: true }
    );
  }

  // Domain health only moves on confirmed tracking verdicts, never on a run that is still
  // waiting for its confirmation retry or that a bot wall blocked.
  if (updated.domain_id && !payload.awaiting_confirmation && VERDICT_STATUSES.has(payload.status)) {
    await supabase
      .from("domains")
      .update({ last_health_score: payload.health_score, last_verified_at: new Date().toISOString() })
      .eq("id", updated.domain_id);
  }

  if (updated.public_slug) {
    revalidatePath(`/audit/${updated.public_slug}`);
  }

  if (updated.run_type === "free_audit") {
    let host = "";
    try {
      host = new URL(updated.target_url).hostname;
    } catch {
      // keep empty
    }
    const currencies = Object.values(payload.consent_results ?? {}).flatMap((phase) =>
      ((phase as { events?: Array<{ currency?: string | null }> } | null)?.events ?? []).map((e) => e.currency ?? null)
    );
    await track("public_audit_completed", {
      properties: {
        status: payload.status,
        score_band: payload.health_score >= 90 ? "healthy" : payload.health_score >= 60 ? "warning" : "leak",
        cmp: Boolean(payload.cmp_detected),
        region: inferStoreRegion({ hostname: host, currencies }).region,
      },
    });
  }

  const journeyId = updated.journey_id ?? payload.journey_id ?? null;
  if (journeyId && updated.workspace_id) {
    try {
      const [{ data: ws }, { data: emailRows }] = await Promise.all([
        supabase
          .from("workspaces")
          .select("slack_webhook_url_enc, email_alerts_enabled")
          .eq("id", updated.workspace_id)
          .maybeSingle(),
        supabase.rpc("get_workspace_member_emails", { p_workspace_id: updated.workspace_id }),
      ]);

      let slackUrl: string | null = null;
      if (ws?.slack_webhook_url_enc) {
        try {
          slackUrl = decryptSecret(ws.slack_webhook_url_enc);
        } catch {
          slackUrl = null;
        }
      }
      const emailsOn = (ws as { email_alerts_enabled?: boolean } | null)?.email_alerts_enabled !== false;
      const alertEmails = emailsOn ? ((emailRows ?? []) as { email: string }[]).map((r) => r.email) : [];
      const consent = payload.consent_results as { console_errors?: unknown };

      await processJourneyIncidentLifecycle({
        runId: updated.id,
        parentRunId: payload.parent_run_id ?? null,
        journeyId,
        isConfirmationRetry: payload.is_confirmation_retry,
        status: payload.status,
        awaitingConfirmation: payload.awaiting_confirmation,
        violations: payload.findings as AssertionViolation[],
        afterSnapshot: payload.consent_results,
        consoleErrors: Array.isArray(consent.console_errors) ? (consent.console_errors as string[]) : [],
        updatedSteps: payload.updated_steps ?? null,
        decryptedSlackUrl: slackUrl,
        alertEmails,
      });
      revalidatePath("/dashboard", "layout");
    } catch (err) {
      // The run is saved; log and let the next run retry the incident logic.
      console.error("[worker/callback] incident lifecycle failed", updated.id, err);
    }
  }

  return NextResponse.json({ received: true, run_id: updated.id }, { status: 200 });
}
