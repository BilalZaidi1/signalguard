import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret } from "./crypto";
import { enqueueJourneyJobs } from "./queues";

export interface DomainForRun {
  id: string;
  workspace_id: string;
  custom_user_agent: string | null;
  custom_header_key: string | null;
  custom_header_val_enc: string | null;
}

export interface JourneyForRun {
  id: string;
  start_url: string;
  proxy_region: string;
  steps_json: unknown;
  baseline_assertions: unknown;
}

function customHeaderFor(domain: DomainForRun): { key: string; value: string } | null {
  if (!domain.custom_header_key || !domain.custom_header_val_enc) return null;
  try {
    return { key: domain.custom_header_key, value: decryptSecret(domain.custom_header_val_enc) };
  } catch {
    return null;
  }
}

/**
 * Creates a queued run per journey and sends them to the same Cloudflare Queue the scheduler
 * uses. Runs that could not be sent are deleted so nothing sits in "queued" forever.
 * Needs the service-role client (runs are server-written).
 */
export async function startJourneyRuns(
  service: SupabaseClient,
  domain: DomainForRun,
  journeys: JourneyForRun[],
  runType: "manual" | "webhook_deploy"
): Promise<{ runIds: string[]; failed: number; error?: string }> {
  if (journeys.length === 0) return { runIds: [], failed: 0 };

  const rows = journeys.map((j) => ({
    id: crypto.randomUUID(),
    workspace_id: domain.workspace_id,
    domain_id: domain.id,
    journey_id: j.id,
    target_url: j.start_url,
    proxy_region: j.proxy_region,
    run_type: runType,
    status: "queued",
  }));
  const { error: insertError } = await service.from("audit_runs").insert(rows);
  if (insertError) return { runIds: [], failed: journeys.length, error: insertError.message };

  const header = customHeaderFor(domain);
  const jobs = journeys.map((j, i) => ({
    run_id: rows[i]!.id,
    parent_run_id: null,
    journey_id: j.id,
    domain_id: domain.id,
    workspace_id: domain.workspace_id,
    start_url: j.start_url,
    steps: j.steps_json,
    assertions: j.baseline_assertions,
    custom_user_agent: domain.custom_user_agent,
    custom_header: header,
    is_confirmation_retry: false,
  }));

  let failedIdx: number[] = [];
  let error: string | undefined;
  try {
    failedIdx = (await enqueueJourneyJobs(jobs)).failedIndexes;
  } catch (err) {
    failedIdx = jobs.map((_, i) => i);
    error = err instanceof Error ? err.message : "Queue unavailable";
  }

  if (failedIdx.length > 0) {
    await service
      .from("audit_runs")
      .delete()
      .in(
        "id",
        failedIdx.map((i) => rows[i]!.id)
      )
      .eq("status", "queued");
  }
  const failedSet = new Set(failedIdx);
  return { runIds: rows.filter((_, i) => !failedSet.has(i)).map((r) => r.id), failed: failedIdx.length, error };
}
