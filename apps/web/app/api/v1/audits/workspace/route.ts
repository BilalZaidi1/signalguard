import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  assertPublicHostnameDns,
  deniedMessage,
  normalizeAndValidateTargetUrl,
  SsrfValidationError,
} from "@signalguard/core";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { enforcePublicIpRateLimit, signStreamToken } from "@/lib/security";
import { WORKSPACE_COOKIE, permissionsInWorkspace } from "@/lib/workspace";

const RequestSchema = z.object({
  target_url: z.string().min(3).max(2048),
  region: z.enum(["eu", "us"]).optional().default("eu"),
});

const HOURLY_LIMIT = 30;

function fail(status: number, code: string, message: string, requestId: string) {
  return NextResponse.json({ error: { code, message, request_id: requestId } }, { status, headers: { "X-Request-Id": requestId } });
}

/**
 * Starts a 3-state audit for a signed-in user. The run belongs to their current
 * workspace (and to a monitored domain when the hostname matches), so it shows in
 * the dashboard and is kept for the plan's retention period.
 */
export async function POST(req: NextRequest) {
  const requestId = `req_${nanoid(12)}`;

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail(401, "ERR_UNAUTHENTICATED", "Your session has ended. Sign in again.", requestId);

  // RLS only returns workspaces the user belongs to.
  const { data: workspaces } = await supabase.from("workspaces").select("id").order("created_at", { ascending: true });
  const selectedId = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const workspace = workspaces?.find((w) => w.id === selectedId) ?? workspaces?.[0];
  if (!workspace) return fail(403, "ERR_NO_WORKSPACE", "Create a workspace first.", requestId);
  if (!(await permissionsInWorkspace(supabase, user.id, workspace.id)).includes("journeys.run")) {
    return fail(403, "ERR_FORBIDDEN", deniedMessage("journeys.run"), requestId);
  }

  const parsed = RequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "ERR_INVALID_URL", "Enter a valid public website URL (e.g., https://store.com).", requestId);
  const { target_url, region } = parsed.data;

  const rl = await enforcePublicIpRateLimit(`user:${user.id}`, HOURLY_LIMIT);
  if (!rl.allowed) {
    return fail(429, "ERR_RATE_LIMIT_EXCEEDED", `You've run ${HOURLY_LIMIT} audits this hour. Try again shortly.`, requestId);
  }

  try {
    const normalizedUrl = normalizeAndValidateTargetUrl(target_url);
    await assertPublicHostnameDns(normalizedUrl.hostname);

    const service = getSupabaseServiceClient();
    const host = normalizedUrl.hostname.replace(/^www\./, "");
    const { data: domain } = await service
      .from("domains")
      .select("id")
      .eq("workspace_id", workspace.id)
      .in("hostname", [host, `www.${host}`])
      .limit(1)
      .maybeSingle();

    const publicSlug = nanoid(12);
    const { data: runRow, error } = await service
      .from("audit_runs")
      .insert({
        workspace_id: workspace.id,
        domain_id: domain?.id ?? null,
        public_slug: publicSlug,
        target_url: normalizedUrl.toString(),
        proxy_region: region,
        run_type: "manual",
        status: "queued",
      })
      .select("id")
      .single();
    if (error || !runRow) throw new Error(error?.message || "Failed to enqueue audit run");

    const token = signStreamToken({ audit_id: runRow.id, target_url: normalizedUrl.toString(), region, ttlSeconds: 120 });
    const streamBase = process.env.NEXT_PUBLIC_WORKER_STREAM_BASE_URL || "https://stream.signalguard.dev";

    return NextResponse.json(
      {
        audit_id: runRow.id,
        public_slug: publicSlug,
        status: "queued",
        stream_url: `${streamBase}/v1/audits/${runRow.id}/stream?token=${encodeURIComponent(token)}`,
        report_url: `/dashboard/audit/${publicSlug}`,
      },
      { status: 202, headers: { "X-Request-Id": requestId } }
    );
  } catch (err) {
    if (err instanceof SsrfValidationError) return fail(400, err.code, err.message, requestId);
    console.error("[audits/workspace]", requestId, err);
    return fail(500, "ERR_INTERNAL", "Unable to start the audit right now.", requestId);
  }
}
