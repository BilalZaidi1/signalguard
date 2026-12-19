import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PLAN_LIMITS, deniedMessage, urlBelongsToDomain } from "@signalguard/core";
import { decryptSecret } from "@/lib/crypto";
import { enforcePublicIpRateLimit, signInternalRequest } from "@/lib/security";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { readWorkerFailure } from "@/lib/worker-response";
import { permissionsInWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";
export const maxDuration = 120;

const SCANS_PER_HOUR = 10;

const BodySchema = z.object({
  domain_id: z.string().uuid(),
  start_url: z.string().url().max(2000).optional(),
});

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** Crawls the domain in a real browser and returns suggested journeys for the builder. */
export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("UNAUTHORIZED", "Sign in again.", 401);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("BAD_INPUT", "Pick a domain to scan.", 422);

  // RLS: only returns the domain if the user is a member of its workspace.
  const { data: domain } = await supabase
    .from("domains")
    .select("id, hostname, workspace_id, custom_user_agent, custom_header_key, custom_header_val_enc, workspaces(plan_tier)")
    .eq("id", parsed.data.domain_id)
    .maybeSingle();
  if (!domain) return fail("NOT_FOUND", "Domain not found.", 404);
  const permissions = await permissionsInWorkspace(supabase, user.id, domain.workspace_id);
  if (!permissions.includes("journeys.manage")) {
    return fail("FORBIDDEN", deniedMessage("journeys.manage"), 403);
  }

  const tier = (domain.workspaces as unknown as { plan_tier: keyof typeof PLAN_LIMITS } | null)?.plan_tier ?? "free";
  if (PLAN_LIMITS[tier].activeJourneys === 0) return fail("PLAN_REQUIRED", "Journeys start on the Site plan.", 403);

  const startUrl = parsed.data.start_url ?? `https://${domain.hostname}/`;
  if (!urlBelongsToDomain(startUrl, domain.hostname)) return fail("URL_OUTSIDE_DOMAIN", `The URL must be on ${domain.hostname}.`, 422);

  const rl = await enforcePublicIpRateLimit(`plan:${domain.workspace_id}`, SCANS_PER_HOUR);
  if (!rl.allowed) return fail("RATE_LIMITED", `Scan limit reached. Try again in ${Math.ceil(rl.retryAfterSec / 60)} min.`, 429);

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

  const body = JSON.stringify({ start_url: startUrl, custom_user_agent: domain.custom_user_agent, custom_header: customHeader });
  const call = () =>
    fetch(`${workerUrl.replace(/\/$/, "")}/v1/scan-site`, {
      method: "POST",
      headers: signInternalRequest(body),
      body,
      signal: AbortSignal.timeout(100_000),
    });
  try {
    let res = await call();
    if (!res.ok) {
      let failure = await readWorkerFailure(res, "scan");
      // The browser pool can be briefly busy; one retry covers most of it. A scan stopped for
      // running out of CPU time would only stop again.
      if (failure.retryable) {
        await new Promise((r) => setTimeout(r, 8_000));
        res = await call();
        if (!res.ok) failure = await readWorkerFailure(res, "scan");
      }
      if (!res.ok) return fail(failure.code, failure.message, failure.status);
    }
    const result = (await res.json()) as {
      plans?: { start_url: string }[];
      redirect?: { from: string; to: string; same_site: boolean } | null;
    } & Record<string, unknown>;
    const plans = result.plans ?? [];
    // Defence in depth: the builder only gets start URLs on this domain…
    const inDomain = plans.filter((p) => urlBelongsToDomain(p.start_url, domain.hostname));
    // …plus, when the site sent the browser to another host (a country store), the plans found
    // there, which the user can take to that host as its own domain.
    const redirectTo = result.redirect?.to?.toLowerCase() ?? null;
    const landedOutside = Boolean(redirectTo && !urlBelongsToDomain(`https://${redirectTo}/`, domain.hostname));
    const offsite = landedOutside ? plans.filter((p) => hostOf(p.start_url) === redirectTo) : [];
    let redirectDomainId: string | null = null;
    if (landedOutside && redirectTo) {
      const { data: existing } = await supabase
        .from("domains")
        .select("id")
        .eq("workspace_id", domain.workspace_id)
        .eq("hostname", redirectTo)
        .maybeSingle();
      redirectDomainId = existing?.id ?? null;
    }
    return NextResponse.json({
      ...result,
      plans: inDomain,
      offsite_plans: offsite,
      redirect_domain_id: redirectDomainId,
      can_add_domain: permissions.includes("domains.manage"),
    });
  } catch {
    return fail("WORKER_TIMEOUT", "The site scan did not finish in time. Try again, or enter the steps yourself.", 504);
  }
}
