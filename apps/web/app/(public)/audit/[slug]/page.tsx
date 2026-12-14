import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { AuditReportView, type PublicAuditPayload } from "@/components/audit/AuditReportView";
import type { AuditFinding } from "@signalguard/core";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "3-State Tracking & Consent Audit — SignalGuard",
  robots: { index: false, follow: false },
};

export default async function PublicAuditPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = getSupabaseServiceClient();

  const { data: run } = await supabase
    .from("audit_runs")
    .select(
      "id, public_slug, target_url, proxy_region, status, health_score, cmp_detected, consent_results, findings_json, duration_ms, expires_at, created_at"
    )
    .eq("public_slug", slug)
    .maybeSingle();

  if (!run) {
    notFound();
  }

  let hostname = run.target_url;
  try {
    hostname = new URL(run.target_url).hostname;
  } catch {
    // fallback
  }

  // Expired 7-day free audit state (FSD FS-07.1 / Design Doc Section 7)
  if (run.expires_at && new Date(run.expires_at).getTime() < Date.now()) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-4 text-center">
        <div className="w-full rounded-[10px] border border-border-hairline bg-surface p-8">
          <div className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
            Audit Expired · HTTP 410
          </div>
          <h1 className="mt-2 text-[22px] font-semibold text-ink-primary">{hostname}</h1>
          <p className="mt-2 text-[14px] text-ink-secondary">
            Free public tracking &amp; consent audits expire automatically after 7 days.
          </p>
          <a
            href={`/?url=${encodeURIComponent(run.target_url)}`}
            className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-[6px] bg-ink-primary px-5 text-[14px] font-medium text-white hover:opacity-90"
          >
            Run Fresh 20-Second Scan Now →
          </a>
        </div>
      </main>
    );
  }

  const findings = (run.findings_json ?? []) as AuditFinding[];
  const firstFinding = findings[0];

  const payload: PublicAuditPayload = {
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
    consent_results: run.consent_results as PublicAuditPayload["consent_results"],
    findings,
    ai_fix_preview: firstFinding
      ? {
          unlocked_issue_index: 0,
          locked_remaining_count: Math.max(0, findings.length - 1),
          executive_impact: firstFinding.summary,
          remediation_steps: [
            `Inspect ${firstFinding.vendor.toUpperCase()} (${firstFinding.tag_id ?? "tag"}) inside Google Tag Manager Consent Overview.`,
            "Ensure ad_storage and analytics_storage default to 'denied' prior to user CMP interaction.",
          ],
          code_or_gtm_snippet:
            "gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });",
        }
      : null,
  };

  return (
    <div className="min-h-screen bg-canvas pb-16">
      <nav className="border-b border-border-hairline bg-surface">
        <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between px-4 sm:px-6">
          <a href="/" className="text-[14px] font-semibold tracking-tight text-ink-primary">
            SignalGuard
          </a>
          <a
            href="/"
            className="text-[13px] font-medium text-ink-secondary hover:text-ink-primary"
          >
            Run Another Audit →
          </a>
        </div>
      </nav>
      <AuditReportView audit={payload} />
    </div>
  );
}
