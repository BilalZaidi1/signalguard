import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServiceClient } from "@/lib/supabase";
import type { AuditFinding } from "@signalguard/core";

function buildDeterministicPreviewFix(findings: AuditFinding[]) {
  const first = findings[0];
  if (!first) return null;

  const snippetByCode: Record<string, { steps: string[]; snippet: string }> = {
    CRITICAL_PRE_CONSENT_LEAK: {
      steps: [
        `Open Google Tag Manager and inspect your ${first.vendor.toUpperCase()} base tag (${first.tag_id ?? "ID"}).`,
        "Under Advanced Settings -> Consent Settings, set 'Require additional consent for tag to fire' to 'ad_storage' (and 'analytics_storage' for GA4).",
        "Verify Consent Overview shows zero marketing tags firing on Initialization or Container Loaded without consent.",
      ],
      snippet: `gtag('consent', 'default', {\n  ad_storage: 'denied',\n  analytics_storage: 'denied',\n  ad_user_data: 'denied',\n  ad_personalization: 'denied'\n});`,
    },
    CRITICAL_REJECT_LEAK: {
      steps: [
        "Verify your CMP 'Reject All' action pushes a consent update event denying ad_storage and analytics_storage.",
        `Confirm ${first.vendor.toUpperCase()} is not hardcoded in theme.liquid outside GTM consent gating.`,
      ],
      snippet: `gtag('consent', 'update', {\n  ad_storage: 'denied',\n  analytics_storage: 'denied'\n});`,
    },
    CONSENT_MODE_V2_MISCONFIG: {
      steps: [
        "Load your Consent Mode v2 default command BEFORE the GTM container snippet in <head>.",
        "Confirm your CMP template maps user opt-in to all four v2 signals: ad_storage, analytics_storage, ad_user_data, and ad_personalization.",
      ],
      snippet: `gtag('consent', 'update', {\n  ad_storage: 'granted',\n  analytics_storage: 'granted',\n  ad_user_data: 'granted',\n  ad_personalization: 'granted'\n});`,
    },
    DUPLICATE_BASE_TAG: {
      steps: [
        `Search your storefront theme and Shopify Customer Events for duplicate ${first.vendor.toUpperCase()} (${first.tag_id ?? ""}) snippets.`,
        "Keep a single authoritative source (either native app integration OR GTM—never both).",
      ],
      snippet: `// Ensure fbq('init', '${first.tag_id ?? "PIXEL_ID"}') executes once per page load`,
    },
    MISSING_META_EVENT_ID: {
      steps: [
        "Generate a deterministic UUID per conversion event and pass it identically to Meta Browser Pixel (eventID) and Conversions API (event_id).",
      ],
      snippet: `fbq('track', 'AddToCart', { value: 49.00, currency: 'USD' }, { eventID: 'atc_' + crypto.randomUUID() });`,
    },
  };

  const template = snippetByCode[first.code] ?? snippetByCode.CRITICAL_PRE_CONSENT_LEAK!;
  return {
    unlocked_issue_index: 0,
    locked_remaining_count: Math.max(0, findings.length - 1),
    executive_impact: first.summary,
    remediation_steps: template.steps,
    code_or_gtm_snippet: template.snippet,
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const supabase = getSupabaseServiceClient();

  const { data: run, error } = await supabase
    .from("audit_runs")
    .select(
      "id, public_slug, target_url, proxy_region, status, health_score, cmp_detected, consent_results, findings_json, duration_ms, expires_at, created_at"
    )
    .eq("public_slug", slug)
    .maybeSingle();

  if (error || !run) {
    return NextResponse.json(
      { error: { code: "ERR_AUDIT_NOT_FOUND", message: "Audit report not found." } },
      { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } }
    );
  }

  let hostname = run.target_url;
  try {
    hostname = new URL(run.target_url).hostname;
  } catch {
    // keep fallback
  }

  if (run.expires_at && new Date(run.expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      {
        error: {
          code: "ERR_AUDIT_EXPIRED",
          message: "Free public audits expire after 7 days.",
          details: { hostname, target_url: run.target_url },
        },
      },
      { status: 410, headers: { "X-Robots-Tag": "noindex, nofollow" } }
    );
  }

  const findings = (run.findings_json ?? []) as AuditFinding[];

  return NextResponse.json(
    {
      audit_id: run.id,
      public_slug: run.public_slug,
      target_url: run.target_url,
      hostname,
      proxy_region: run.proxy_region,
      status: run.status,
      health_score: run.health_score ?? 0,
      cmp_detected: run.cmp_detected,
      duration_ms: run.duration_ms ?? 0,
      created_at: run.created_at,
      expires_at: run.expires_at,
      consent_results: run.consent_results,
      findings,
      ai_fix_preview: buildDeterministicPreviewFix(findings),
    },
    {
      status: 200,
      headers: {
        "X-Robots-Tag": "noindex, nofollow",
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600",
      },
    }
  );
}
