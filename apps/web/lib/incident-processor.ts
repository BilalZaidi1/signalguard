import type { AssertionViolation } from "@signalguard/core";
import { getSupabaseServiceClient } from "./supabase";
import { generateIncidentFixTicket } from "./triage";
import { dispatchResendAlertEmail, dispatchSlackWebhook } from "./alerts";

export interface ProcessedCallbackInput {
  runId: string;
  parentRunId?: string | null;
  journeyId: string;
  isConfirmationRetry: boolean;
  status: string;
  awaitingConfirmation: boolean;
  violations: AssertionViolation[];
  afterSnapshot: unknown;
  consoleErrors: string[];
  updatedSteps?: unknown[] | null;
  decryptedSlackUrl?: string | null;
  /** Workspace members who get email alerts (empty when email alerts are off). */
  alertEmails?: string[];
}

export async function processJourneyIncidentLifecycle(
  input: ProcessedCallbackInput
): Promise<void> {
  const supabase = getSupabaseServiceClient();
  const appBase = process.env.NEXT_PUBLIC_APP_URL || "https://signalguard.dev";
  const emails = input.alertEmails ?? [];

  const { data: journey } = await supabase
    .from("journeys")
    .select("id, workspace_id, domain_id, name, start_url, domains(hostname)")
    .eq("id", input.journeyId)
    .single();

  if (!journey) return;
  const hostname =
    (journey.domains as unknown as { hostname?: string } | null)?.hostname ?? "unknown-domain";

  // Persist auto-healed selectors back to journey definition immediately
  if (input.updatedSteps && input.updatedSteps.length > 0) {
    await supabase
      .from("journeys")
      .update({ steps_json: input.updatedSteps, updated_at: new Date().toISOString() })
      .eq("id", journey.id);
  }

  // Case 1: the confirmation retry settles run #1. Passed -> run #1 was transient (no alert),
  // and we fall through so open incidents resolve too. Anything else -> run #1 is no longer
  // waiting; a confirmed failure opens incidents below, a blocked/errored retry is inconclusive.
  if (input.isConfirmationRetry && input.parentRunId) {
    await supabase
      .from("audit_runs")
      .update(
        input.status === "passed"
          ? { status: "transient_recovered", awaiting_confirmation: false }
          : { awaiting_confirmation: false }
      )
      .eq("id", input.parentRunId);
  }

  // Case 2: Scheduled run PASSED -> resolve any open/muted incidents on this journey
  if (input.status === "passed") {
    const { data: openIncidents } = await supabase
      .from("incidents")
      .select("id, status, severity, category")
      .eq("journey_id", journey.id)
      .in("status", ["open", "muted"]);

    if (openIncidents && openIncidents.length > 0) {
      const nowIso = new Date().toISOString();
      await supabase
        .from("incidents")
        .update({ status: "resolved", resolved_at: nowIso, updated_at: nowIso })
        .in(
          "id",
          openIncidents.map((i) => i.id)
        );

      for (const inc of openIncidents) {
        if (inc.status !== "open") continue; // muted incidents resolve silently
        const alert = {
          type: "resolved" as const,
          severity: inc.severity as "critical" | "warning",
          hostname,
          journeyName: journey.name,
          categoryLabel: inc.category.replace(/_/g, " "),
          executiveImpact: `All baseline tracking & consent checks passed on ${hostname}.`,
          remediationSteps: [],
          incidentUrl: `${appBase}/dashboard/incidents/${inc.id}`,
        };
        if (input.decryptedSlackUrl) await dispatchSlackWebhook(input.decryptedSlackUrl, alert);
        if (emails.length > 0) await dispatchResendAlertEmail(emails, alert);
      }
    }
    return;
  }

  // Case 3: Run #1 awaiting 60s confirmation -> do not open incidents yet
  if (input.awaitingConfirmation) return;

  // Case 4: confirmed failure (run #2 failed too) -> deduplicate, AI triage, alert
  if (!input.isConfirmationRetry || input.violations.length === 0) return;

  const { data: lastGood } = await supabase
    .from("audit_runs")
    .select("id, consent_results")
    .eq("journey_id", journey.id)
    .eq("status", "passed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  for (const violation of input.violations) {
    const { data: existing } = await supabase
      .from("incidents")
      .select("id, status, muted_until, last_notified_at")
      .eq("journey_id", journey.id)
      .eq("category", violation.category)
      .in("status", ["open", "muted"])
      .maybeSingle();

    const now = Date.now();
    if (existing) {
      const isMuted =
        existing.status === "muted" &&
        existing.muted_until &&
        new Date(existing.muted_until).getTime() > now;
      const notifiedWithin24h =
        existing.last_notified_at &&
        now - new Date(existing.last_notified_at).getTime() < 24 * 3600_000;

      await supabase
        .from("incidents")
        .update({ latest_run_id: input.runId, updated_at: new Date().toISOString() })
        .eq("id", existing.id);

      if (isMuted || notifiedWithin24h) continue;
    }

    // Generate AI Root-Cause Ticket strictly on new confirmed incident
    const newIncidentId = existing?.id ?? crypto.randomUUID();
    const incidentUrl = `${appBase}/dashboard/incidents/${newIncidentId}`;

    const ticket = await generateIncidentFixTicket({
      hostname,
      journeyName: journey.name,
      targetUrl: journey.start_url,
      incidentUrl,
      violation,
      beforeSnapshot: lastGood?.consent_results ?? null,
      afterSnapshot: input.afterSnapshot,
      consoleErrors: input.consoleErrors,
    });

    const nowIso = new Date().toISOString();
    if (!existing) {
      await supabase.from("incidents").insert({
        id: newIncidentId,
        workspace_id: journey.workspace_id,
        domain_id: journey.domain_id,
        journey_id: journey.id,
        first_run_id: input.parentRunId ?? input.runId,
        latest_run_id: input.runId,
        last_good_run_id: lastGood?.id ?? null,
        severity: violation.severity,
        category: violation.category,
        status: "open",
        ai_summary: ticket.executive_impact,
        ai_root_cause: ticket.technical_root_cause,
        ai_remediation_steps: ticket.remediation_steps,
        ai_code_snippet: ticket.code_or_gtm_snippet,
        ai_fix_markdown: ticket.markdown_export,
        ai_fallback_used: ticket.ai_fallback_used,
        last_notified_at: nowIso,
      });
    } else {
      await supabase
        .from("incidents")
        .update({ last_notified_at: nowIso })
        .eq("id", existing.id);
    }

    const alert = {
      type: "opened" as const,
      severity: violation.severity,
      hostname,
      journeyName: journey.name,
      categoryLabel: violation.category.replace(/_/g, " "),
      executiveImpact: ticket.executive_impact,
      remediationSteps: ticket.remediation_steps,
      incidentUrl,
    };

    if (input.decryptedSlackUrl) await dispatchSlackWebhook(input.decryptedSlackUrl, alert);
    if (emails.length > 0) await dispatchResendAlertEmail(emails, alert);
  }
}
