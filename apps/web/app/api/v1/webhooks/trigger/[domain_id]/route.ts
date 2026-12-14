import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { constantTimeEqualStrings, decryptSecret, hashSha256Hex } from "@/lib/crypto";
import { getSupabaseServiceClient } from "@/lib/supabase";

const DeployBodySchema = z
  .object({
    commit_sha: z.string().max(64).optional(),
    deploy_env: z.string().max(64).optional(),
  })
  .optional();

const COOLDOWN_SECONDS = 600; // 10 minutes
const DAILY_FAIR_USE_CAP = 10;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ domain_id: string }> }
) {
  const requestId = `req_${nanoid(12)}`;
  const { domain_id } = await context.params;

  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(sg_wh_[A-Za-z0-9]+)$/);
  if (!match?.[1]) {
    return NextResponse.json(
      {
        error: {
          code: "ERR_UNAUTHORIZED",
          message: "Provide a valid Authorization: Bearer sg_wh_... token.",
          request_id: requestId,
        },
      },
      { status: 401, headers: { "X-Request-Id": requestId } }
    );
  }

  const providedHash = hashSha256Hex(match[1]);
  const supabase = getSupabaseServiceClient();

  const { data: domain } = await supabase
    .from("domains")
    .select(
      "id, workspace_id, hostname, is_paused_by_plan, webhook_token_hash, last_webhook_triggered_at, custom_user_agent, custom_header_key, custom_header_val_enc, workspaces(plan_tier, billing_status)"
    )
    .eq("id", domain_id)
    .maybeSingle();

  if (
    !domain ||
    !domain.webhook_token_hash ||
    !constantTimeEqualStrings(providedHash, domain.webhook_token_hash)
  ) {
    return NextResponse.json(
      {
        error: {
          code: "ERR_UNAUTHORIZED",
          message: "Invalid deploy webhook token or domain ID.",
          request_id: requestId,
        },
      },
      { status: 401, headers: { "X-Request-Id": requestId } }
    );
  }

  const ws = domain.workspaces as unknown as {
    plan_tier: string;
    billing_status: string;
  } | null;

  if (
    !ws ||
    (ws.plan_tier !== "agency" && ws.plan_tier !== "scale") ||
    ws.billing_status === "canceled" ||
    domain.is_paused_by_plan
  ) {
    return NextResponse.json(
      {
        error: {
          code: "FEATURE_REQUIRES_AGENCY_TIER",
          message: "CI/CD deploy webhooks require an active Agency or Scale subscription.",
          request_id: requestId,
        },
      },
      { status: 403, headers: { "X-Request-Id": requestId } }
    );
  }

  // 1. 10-minute cooldown guard
  if (domain.last_webhook_triggered_at) {
    const elapsedSec = Math.floor(
      (Date.now() - new Date(domain.last_webhook_triggered_at).getTime()) / 1000
    );
    if (elapsedSec < COOLDOWN_SECONDS) {
      const retryAfter = COOLDOWN_SECONDS - elapsedSec;
      return NextResponse.json(
        {
          error: {
            code: "ERR_RATE_LIMIT_EXCEEDED",
            message: `Deploy trigger cooldown active. Retry in ${retryAfter} seconds.`,
            request_id: requestId,
          },
        },
        {
          status: 429,
          headers: {
            "X-Request-Id": requestId,
            "Retry-After": String(retryAfter),
          },
        }
      );
    }
  }

  // 2. Fair-use cap: 10 webhook triggers / domain / 24 hours
  const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count: recentTriggers } = await supabase
    .from("audit_runs")
    .select("id", { count: "exact", head: true })
    .eq("domain_id", domain.id)
    .eq("run_type", "webhook_deploy")
    .gte("created_at", since24h);

  if ((recentTriggers ?? 0) >= DAILY_FAIR_USE_CAP) {
    return NextResponse.json(
      {
        error: {
          code: "ERR_RATE_LIMIT_EXCEEDED",
          message: "Daily deploy webhook fair-use limit (10 triggers/24h) reached for this domain.",
          request_id: requestId,
        },
      },
      { status: 429, headers: { "X-Request-Id": requestId, "Retry-After": "3600" } }
    );
  }

  const bodyJson = await req.json().catch(() => ({}));
  DeployBodySchema.safeParse(bodyJson);

  // 3. Enqueue all active journeys for this domain
  const { data: journeys } = await supabase
    .from("journeys")
    .select("id, start_url, proxy_region, steps_json, baseline_assertions")
    .eq("domain_id", domain.id)
    .eq("is_active", true);

  if (!journeys || journeys.length === 0) {
    return NextResponse.json(
      {
        domain_id: domain.id,
        triggered_run_ids: [],
        cooldown_seconds: COOLDOWN_SECONDS,
      },
      { status: 202, headers: { "X-Request-Id": requestId } }
    );
  }

  const decryptedHeaderVal = domain.custom_header_val_enc
    ? decryptSecret(domain.custom_header_val_enc)
    : null;

  const triggeredRunIds: string[] = [];
  const queueDispatchUrl = process.env.WORKER_QUEUE_DISPATCH_URL;
  const workerSecret = process.env.INTERNAL_CALLBACK_SECRET;

  for (const j of journeys) {
    const { data: runRow } = await supabase
      .from("audit_runs")
      .insert({
        workspace_id: domain.workspace_id,
        domain_id: domain.id,
        journey_id: j.id,
        target_url: j.start_url,
        proxy_region: j.proxy_region,
        run_type: "webhook_deploy",
        status: "queued",
      })
      .select("id")
      .single();

    if (!runRow) continue;
    triggeredRunIds.push(runRow.id);

    if (queueDispatchUrl && workerSecret) {
      await fetch(queueDispatchUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${workerSecret}`,
        },
        body: JSON.stringify({
          run_id: runRow.id,
          journey_id: j.id,
          domain_id: domain.id,
          workspace_id: domain.workspace_id,
          start_url: j.start_url,
          steps: j.steps_json,
          assertions: j.baseline_assertions,
          custom_user_agent: domain.custom_user_agent,
          custom_header:
            domain.custom_header_key && decryptedHeaderVal
              ? { key: domain.custom_header_key, value: decryptedHeaderVal }
              : null,
          is_confirmation_retry: false,
        }),
      });
    }
  }

  await supabase
    .from("domains")
    .update({ last_webhook_triggered_at: new Date().toISOString() })
    .eq("id", domain.id);

  return NextResponse.json(
    {
      domain_id: domain.id,
      triggered_run_ids: triggeredRunIds,
      cooldown_seconds: COOLDOWN_SECONDS,
    },
    { status: 202, headers: { "X-Request-Id": requestId } }
  );
}
