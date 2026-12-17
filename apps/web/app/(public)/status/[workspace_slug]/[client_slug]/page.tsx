import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { safeBrandLogoUrl } from "@/lib/brand-logo";
import { verifyStatusAccessCookie } from "@/lib/crypto";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { StatusPill } from "@/components/audit/StatusPill";
import { StatusPasscodeGate } from "@/components/status/StatusPasscodeGate";
import { buildDailyHealth, summarizeHealth, type DailyHealthRow } from "@signalguard/core";
import { HealthLegend, HealthStrip } from "@/components/charts/HealthStrip";
import { summarizeHealthLine } from "@/lib/health-format";

const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");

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
  const logoUrl = safeBrandLogoUrl(ws.brand_logo_url);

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
          brandLogoUrl={logoUrl}
        />
      );
    }
  }

  const [{ data: journeys }, { data: healthRows }] = await Promise.all([
    supabase
      .from("journeys")
      .select("id, name, proxy_region")
      .eq("domain_id", domain.id)
      .eq("is_active", true),
    supabase.rpc("domain_daily_health", { p_domain_id: domain.id, p_days: 30 }),
  ]);
  const rows = (healthRows ?? []) as DailyHealthRow[];
  const domainSummary = summarizeHealth(buildDailyHealth(rows, { days: 30 }));

  const allPassed = (domain.last_health_score ?? 100) >= 90;

  return (
    <div className="flex min-h-screen flex-col justify-between bg-canvas">
      <div className="mx-auto w-full max-w-[920px] px-4 py-10 sm:px-6">
        <header className="flex items-center justify-between border-b border-border-hairline pb-6">
          <div>
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt={ws.name} className="max-h-10 max-w-[220px] object-contain" />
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
          <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-border-hairline pt-3 text-[13px]">
            <span className="text-ink-secondary">
              Last 30 days: <span className="font-semibold text-ink-primary">{summarizeHealthLine(domainSummary)}</span>
            </span>
            {domain.last_verified_at && (
              <span className="font-mono text-[12px] text-ink-tertiary">Last verified {new Date(domain.last_verified_at).toUTCString()}</span>
            )}
          </div>
        </section>

        <section className="mt-6 space-y-4">
          {(journeys ?? []).map((j) => {
            const buckets = buildDailyHealth(rows, { days: 30, journeyId: j.id });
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
                <HealthStrip buckets={buckets} label={`${j.name}: daily health over the last 30 days`} size="sm" showLegend={false} />
              </div>
            );
          })}
          {(journeys ?? []).length > 0 && (
            <div className="px-1">
              <HealthLegend />
            </div>
          )}
        </section>
      </div>

      {/* Subtle PLG Viral Footer (Design Doc Screen 6) */}
      <footer className="border-t border-border-hairline py-6 text-center">
        <a
          href={`${SITE_URL}/?utm_source=status_page&utm_medium=badge&utm_campaign=${encodeURIComponent(workspace_slug)}`}
          className="inline-flex items-center gap-2 text-[12px] text-ink-tertiary transition-colors hover:text-ink-primary"
        >
          <span>24/7 Conversion &amp; Consent Monitoring by</span>
          <strong className="font-semibold text-ink-secondary">SignalGuard</strong>
        </a>
      </footer>
    </div>
  );
}
