import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { verifyStatusAccessCookie } from "@/lib/crypto";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { StatusPill } from "@/components/audit/StatusPill";
import { StatusPasscodeGate } from "@/components/status/StatusPasscodeGate";
import {
  TelemetrySparkbar,
  type DailyUptimeBucket,
} from "@/components/status/TelemetrySparkbar";

function build30DayBuckets(
  runs: Array<{ status: string; created_at: string }>
): DailyUptimeBucket[] {
  const buckets: DailyUptimeBucket[] = [];
  const today = new Date();

  for (let offset = 29; offset >= 0; offset--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
    const dateKey = d.toISOString().slice(0, 10);
    const dayRuns = runs.filter((r) => r.created_at.startsWith(dateKey));

    if (dayRuns.length === 0) {
      buckets.push({ date: dateKey, status: "unmonitored", runs_passed: 0, runs_total: 0 });
      continue;
    }

    const passed = dayRuns.filter((r) => r.status === "passed").length;
    const hasFailed = dayRuns.some((r) => r.status === "failed");
    const hasWarning = dayRuns.some(
      (r) => r.status === "warning" || r.status === "blocked_oos" || r.status === "waf_blocked"
    );

    buckets.push({
      date: dateKey,
      status: hasFailed ? "failed" : hasWarning ? "warning" : "passed",
      runs_passed: passed,
      runs_total: dayRuns.length,
    });
  }
  return buckets;
}

export default async function BrandedClientStatusPage({
  params,
}: {
  params: Promise<{ workspace_slug: string; client_slug: string }>;
}) {
  const { workspace_slug, client_slug } = await params;
  const supabase = getSupabaseServiceClient();

  const { data: ws } = await supabase
    .from("workspaces")
    .select("id, name, brand_logo_url, plan_tier")
    .eq("slug", workspace_slug)
    .maybeSingle();

  if (!ws || (ws.plan_tier !== "agency" && ws.plan_tier !== "scale")) {
    notFound();
  }

  // Strictly project non-sensitive columns only (FSD FS-07.2)
  const { data: domain } = await supabase
    .from("domains")
    .select("id, hostname, public_status_enabled, status_passcode_hash, last_health_score, last_verified_at")
    .eq("workspace_id", ws.id)
    .eq("public_status_slug", client_slug)
    .maybeSingle();

  if (!domain || !domain.public_status_enabled) {
    notFound();
  }

  // Optional 6-character passcode gate
  if (domain.status_passcode_hash) {
    const cookieStore = await cookies();
    const token = cookieStore.get(`sg_status_access_${domain.id}`)?.value;
    if (!verifyStatusAccessCookie(token, domain.id)) {
      return (
        <StatusPasscodeGate
          workspaceSlug={workspace_slug}
          clientSlug={client_slug}
          agencyName={ws.name}
          brandLogoUrl={ws.brand_logo_url}
        />
      );
    }
  }

  const since30d = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
  const [{ data: journeys }, { data: runs }] = await Promise.all([
    supabase
      .from("journeys")
      .select("id, name, proxy_region")
      .eq("domain_id", domain.id)
      .eq("is_active", true),
    supabase
      .from("audit_runs")
      .select("journey_id, status, created_at")
      .eq("domain_id", domain.id)
      .gte("created_at", since30d),
  ]);

  const allPassed = (domain.last_health_score ?? 100) >= 90;

  return (
    <div className="flex min-h-screen flex-col justify-between bg-canvas">
      <div className="mx-auto w-full max-w-[920px] px-4 py-10 sm:px-6">
        <header className="flex items-center justify-between border-b border-border-hairline pb-6">
          <div>
            {ws.brand_logo_url ? (
              <img src={ws.brand_logo_url} alt={ws.name} className="max-h-10 object-contain" />
            ) : (
              <span className="text-[16px] font-semibold text-ink-primary">{ws.name}</span>
            )}
          </div>
          <span className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
            Live Tracking &amp; Consent Status
          </span>
        </header>

        <section className="mt-8 rounded-[22px] border border-border-hairline bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink-primary">
                {domain.hostname}
              </h1>
              <p className="mt-1 text-[14px] text-ink-secondary">
                {allPassed
                  ? "All monitored conversion tags and consent states are verified healthy."
                  : "An active tracking or consent anomaly is currently under investigation."}
              </p>
            </div>
            <StatusPill variant={allPassed ? "HEALTHY" : "WARNING"} />
          </div>
          {domain.last_verified_at && (
            <div className="mt-4 border-t border-border-hairline pt-3 font-mono text-[12px] text-ink-tertiary">
              Last verified UTC: {new Date(domain.last_verified_at).toUTCString()}
            </div>
          )}
        </section>

        <section className="mt-6 space-y-4">
          {(journeys ?? []).map((j) => {
            const jRuns = (runs ?? []).filter((r) => r.journey_id === j.id);
            const buckets = build30DayBuckets(jRuns);
            return (
              <div
                key={j.id}
                className="rounded-[22px] border border-border-hairline bg-surface p-5"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[14px] font-semibold text-ink-primary">{j.name}</span>
                  <span className="font-mono text-[11px] text-ink-tertiary uppercase">
                    30-Day History · {j.proxy_region}
                  </span>
                </div>
                <TelemetrySparkbar days={buckets} />
                <div className="mt-2 flex justify-between font-mono text-[11px] text-ink-tertiary">
                  <span>30 days ago</span>
                  <span>Today</span>
                </div>
              </div>
            );
          })}
        </section>
      </div>

      {/* Subtle PLG Viral Footer (Design Doc Screen 6) */}
      <footer className="border-t border-border-hairline py-6 text-center">
        <a
          href={`https://signalguard.dev/?utm_source=status_page&utm_medium=badge&utm_campaign=${encodeURIComponent(workspace_slug)}`}
          className="inline-flex items-center gap-2 text-[12px] text-ink-tertiary transition-colors hover:text-ink-primary"
        >
          <span>24/7 Conversion &amp; Consent Monitoring by</span>
          <strong className="font-semibold text-ink-secondary">SignalGuard</strong>
        </a>
      </footer>
    </div>
  );
}
