import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/cron";
import { decryptSecret } from "@/lib/crypto";
import { enqueueJourneyJobs } from "@/lib/queues";
import { getSupabaseServiceClient } from "@/lib/supabase";

export const runtime = "nodejs";
export const maxDuration = 60;

interface ClaimedJourney {
  run_id: string;
  journey_id: string;
  domain_id: string;
  workspace_id: string;
  start_url: string;
  proxy_region: string;
  steps_json: unknown[];
  baseline_assertions: unknown[];
  custom_user_agent: string | null;
  custom_header_key: string | null;
  custom_header_val_enc: string | null;
}

const BATCH_LIMIT = 200;

export async function POST(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });
  }

  const supabase = getSupabaseServiceClient();
  const { data, error } = await supabase.rpc("claim_due_journeys", { p_limit: BATCH_LIMIT });
  if (error) {
    return NextResponse.json({ error: { code: "CLAIM_FAILED", message: error.message } }, { status: 500 });
  }

  const claimed = (data ?? []) as ClaimedJourney[];
  if (claimed.length === 0) return NextResponse.json({ claimed: 0, enqueued: 0 });

  const jobs = claimed.map((j) => {
    let customHeader: { key: string; value: string } | null = null;
    if (j.custom_header_key && j.custom_header_val_enc) {
      try {
        customHeader = { key: j.custom_header_key, value: decryptSecret(j.custom_header_val_enc) };
      } catch {
        customHeader = null;
      }
    }
    return {
      run_id: j.run_id,
      parent_run_id: null,
      journey_id: j.journey_id,
      domain_id: j.domain_id,
      workspace_id: j.workspace_id,
      start_url: j.start_url,
      steps: j.steps_json,
      assertions: j.baseline_assertions,
      custom_user_agent: j.custom_user_agent,
      custom_header: customHeader,
      is_confirmation_retry: false,
    };
  });

  let enqueued = 0;
  let failedRunIds: string[] = [];
  try {
    const result = await enqueueJourneyJobs(jobs);
    enqueued = result.sent;
    failedRunIds = result.failedIndexes.map((i) => jobs[i]!.run_id);
  } catch {
    failedRunIds = jobs.map((j) => j.run_id);
  }

  if (failedRunIds.length > 0) {
    await supabase.rpc("release_unsent_runs", { p_run_ids: failedRunIds });
  }

  return NextResponse.json(
    { claimed: claimed.length, enqueued, released: failedRunIds.length },
    { status: failedRunIds.length > 0 && enqueued === 0 ? 502 : 200 }
  );
}
