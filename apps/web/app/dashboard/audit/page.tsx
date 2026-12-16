import { HomepageScanner } from "@/components/audit/HomepageScanner";
import { ArrowUpRight, EmptyState, Hero, Panel, Sheet } from "@/components/dashboard/ui";
import { hostnameOf } from "@/lib/audit-report";
import { scoreTone, timeAgo } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Audit — SignalGuard" };

export default async function DashboardAuditPage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const { url } = await searchParams;
  const ctx = await getWorkspaceContext();
  const { supabase, workspace } = ctx;
  const canRun = ctx.can("journeys.run");

  const { data: runs } = await supabase
    .from("audit_runs")
    .select("public_slug, target_url, status, health_score, cmp_detected, proxy_region, created_at")
    .eq("workspace_id", workspace.id)
    .eq("run_type", "manual")
    .is("journey_id", null)
    .order("created_at", { ascending: false })
    .limit(20);

  return (
    <Sheet className="space-y-4">
      <Hero shapesClassName="-right-6 -bottom-6 hidden h-[220px] w-[280px] lg:block">
        <p className="text-[14px] text-white/75">3-state audit</p>
        <h1 className="mt-1 text-[30px] leading-tight font-semibold tracking-[-0.02em] sm:text-[36px]">Audit any store</h1>
        <p className="mt-2 max-w-xl text-[15px] text-white/80">
          Tests GA4, Google Ads, Meta and TikTok across Pre-Consent, Reject All and Accept All. Results are saved to {workspace.name}.
        </p>
        <div className="relative z-10 mt-6 max-w-[680px]">
          {canRun ? (
            <HomepageScanner mode="app" initialUrl={url ?? ""} />
          ) : (
            <p className="rounded-[18px] bg-white/15 px-4 py-3 text-[14px] text-white">
              Your role ({ctx.roleName}) can view audit reports but can't start new audits.
            </p>
          )}
        </div>
      </Hero>

      <Panel title="Recent audits" count={runs?.length ?? 0}>
        {!runs || runs.length === 0 ? (
          <EmptyState title="No audits yet" body="Run your first audit above. Each report is saved here so you can come back to it." />
        ) : (
          <ul className="space-y-2">
            {runs.map((r) => (
              <li key={r.public_slug}>
                <a
                  href={`/dashboard/audit/${r.public_slug}`}
                  className="flex items-center justify-between gap-4 rounded-[18px] bg-surface px-5 py-4 transition-transform hover:-translate-y-0.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[16px] font-semibold">{hostnameOf(r.target_url)}</p>
                    <p className="mt-0.5 text-[13px] text-ink-tertiary">
                      {timeAgo(r.created_at)} · {r.proxy_region.toUpperCase()} · CMP: {r.cmp_detected ?? "none detected"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    {r.health_score != null ? (
                      <span className={`text-[22px] font-semibold tabular-nums ${scoreTone(r.health_score)}`}>
                        {r.health_score ?? "—"}
                        <span className="text-[13px] font-medium text-ink-tertiary">/100</span>
                      </span>
                    ) : (
                      <span className="rounded-full bg-subtle px-2.5 py-0.5 text-[12px] font-semibold capitalize text-ink-secondary">
                        {r.status.replace(/_/g, " ")}
                      </span>
                    )}
                    <ArrowUpRight className="h-4 w-4 text-forest" />
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Sheet>
  );
}
