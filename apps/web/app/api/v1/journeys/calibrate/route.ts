import { NextRequest, NextResponse } from "next/server";
import { CalibrationRequestSchema, PLAN_LIMITS, deniedMessage, suggestBaselineAssertions, urlBelongsToDomain } from "@signalguard/core";
import { decryptSecret } from "@/lib/crypto";
import { enforcePublicIpRateLimit, signInternalRequest } from "@/lib/security";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { readWorkerFailure } from "@/lib/worker-response";
import { permissionsInWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";
export const maxDuration = 120;

const CALIBRATIONS_PER_HOUR = 20;

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("UNAUTHORIZED", "Sign in again.", 401);

  const parsed = CalibrationRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("BAD_INPUT", "Add 1–6 steps of 3–200 characters and a valid start URL.", 422);
  const input = parsed.data;

  // RLS: only returns the domain if the user is a member of its workspace.
  const { data: domain } = await supabase
    .from("domains")
    .select("id, hostname, workspace_id, custom_user_agent, custom_header_key, custom_header_val_enc, workspaces(plan_tier)")
    .eq("id", input.domain_id)
    .maybeSingle();
  if (!domain) return fail("NOT_FOUND", "Domain not found.", 404);
  if (!(await permissionsInWorkspace(supabase, user.id, domain.workspace_id)).includes("journeys.manage")) {
    return fail("FORBIDDEN", deniedMessage("journeys.manage"), 403);
  }

  const tier = (domain.workspaces as unknown as { plan_tier: keyof typeof PLAN_LIMITS } | null)?.plan_tier ?? "free";
  if (PLAN_LIMITS[tier].activeJourneys === 0) return fail("PLAN_REQUIRED", "Journeys start on the Site plan.", 403);
  if (!urlBelongsToDomain(input.start_url, domain.hostname)) {
    return fail("URL_OUTSIDE_DOMAIN", `The start URL must be on ${domain.hostname}.`, 422);
  }

  const rl = await enforcePublicIpRateLimit(`calibrate:${domain.workspace_id}`, CALIBRATIONS_PER_HOUR);
  if (!rl.allowed) return fail("RATE_LIMITED", `Calibration limit reached. Try again in ${Math.ceil(rl.retryAfterSec / 60)} min.`, 429);

  const workerUrl = process.env.AUDITOR_WORKER_URL ?? process.env.NEXT_PUBLIC_WORKER_STREAM_BASE_URL;
  if (!workerUrl) return fail("NOT_CONFIGURED", "Auditor worker URL is not configured.", 500);

  let customHeader: { key: string; value: string } | null = null;
  if (domain.custom_header_key && domain.custom_header_val_enc) {
    try {
      customHeader = { key: domain.custom_header_key, value: decryptSecret(domain.custom_header_val_enc) };
    } catch {
      customHeader = null;
    }
  }

  const body = JSON.stringify({
    start_url: input.start_url,
    instructions: input.instructions,
    custom_user_agent: domain.custom_user_agent,
    custom_header: customHeader,
  });

  let result: { status: string; step_events: Record<number, never[]> } & Record<string, unknown>;
  try {
    const res = await fetch(`${workerUrl.replace(/\/$/, "")}/v1/calibrate`, {
      method: "POST",
      headers: signInternalRequest(body),
      body,
      signal: AbortSignal.timeout(110_000),
    });
    if (!res.ok) {
      const failure = await readWorkerFailure(res, "calibration");
      return fail(failure.code, failure.message, failure.status);
    }
    result = await res.json();
  } catch {
    return fail("WORKER_TIMEOUT", "The calibration browser did not respond in time. Try fewer steps.", 504);
  }

  return NextResponse.json({ ...result, suggested_assertions: suggestBaselineAssertions(result.step_events ?? {}) });
}
