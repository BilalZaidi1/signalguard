import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { AuditReportView } from "@/components/audit/AuditReportView";
import { toAuditPayload, type AuditRunRow } from "@/lib/audit-report";
import { SiteNav } from "@/components/site/SiteNav";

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
        <div className="w-full rounded-[28px] bg-surface p-8 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)]">
          <div className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
            Audit Expired · HTTP 410
          </div>
          <h1 className="mt-2 text-[22px] font-semibold text-ink-primary">{hostname}</h1>
          <p className="mt-2 text-[14px] text-ink-secondary">
            Free public tracking &amp; consent audits expire automatically after 7 days.
          </p>
          <a
            href={`/?url=${encodeURIComponent(run.target_url)}`}
            className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-full bg-forest px-5 text-[14px] font-medium text-white hover:opacity-90"
          >
            Run Fresh 20-Second Scan Now →
          </a>
        </div>
      </main>
    );
  }

  const payload = toAuditPayload(run as AuditRunRow);

  return (
    <div className="min-h-screen">
      <SiteNav />
      <AuditReportView audit={payload} />
    </div>
  );
}
