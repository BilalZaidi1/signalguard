import { notFound } from "next/navigation";
import { ChevronRight, Clock, Globe2, Repeat } from "lucide-react";
import type { Metadata } from "next";
import { setJourneyActive } from "@/app/dashboard/actions";
import { DeleteJourneyButton, JourneySettingsForm, RunNowButton } from "@/components/dashboard/journey-controls";
import { ArrowUpRight, Badge, Card, Hero, Panel, Sheet } from "@/components/dashboard/ui";
import {
  CATEGORY_LABELS,
  REGION_LABELS,
  RUN_TYPE_LABELS,
  SCHEDULE_LABELS,
  VENDOR_LABELS,
  describeCheck,
  scoreTone,
  timeAgo,
  type CheckLike,
} from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";
import { buildDailyHealth, summarizeHealth, type DailyHealthRow } from "@signalguard/core";
import { HealthStrip } from "@/components/charts/HealthStrip";
import { summarizeHealthLine } from "@/lib/health-format";

export const metadata: Metadata = { title: "Journey · SignalGuard" };

interface StepRow {
  order: number;
  natural_desc: string;
  action: string;
  primary_selector: string;
  input_value: string | null;
}

const ACTION_LABELS: Record<string, string> = { click: "Click", fill: "Type", select: "Choose", wait: "Wait", navigate: "Go to" };

export default async function JourneyPage({ params }: { params: Promise<{ id: string; jid: string }> }) {
  const { id, jid } = await params;
  const ctx = await getWorkspaceContext();
  const { supabase, workspace } = ctx;
  const canManageJourneys = ctx.can("journeys.manage");
  const canRun = ctx.can("journeys.run");

  const { data: journey } = await supabase
    .from("journeys")
    .select("id, name, start_url, proxy_region, schedule_preset, is_active, paused_by_plan, next_run_at, steps_json, baseline_assertions, created_at, domain_id, domains(id, hostname, is_paused_by_plan)")
    .eq("id", jid)
    .eq("domain_id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!journey) notFound();
  const domain = journey.domains as unknown as { id: string; hostname: string; is_paused_by_plan: boolean };

  const [{ data: runs }, { data: incidents }, { data: healthRows }] = await Promise.all([
    supabase
      .from("audit_runs")
      .select("id, run_type, status, awaiting_confirmation, health_score, duration_ms, findings_json, created_at")
      .eq("journey_id", journey.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("incidents")
      .select("id, severity, category, status, ai_summary, created_at")
      .eq("journey_id", journey.id)
      .neq("status", "resolved")
      .order("created_at", { ascending: false }),
    supabase.rpc("domain_daily_health", { p_domain_id: domain.id, p_days: 30 }),
  ]);
  const trend = buildDailyHealth((healthRows ?? []) as DailyHealthRow[], { days: 30, journeyId: journey.id });
  const trendSummary = summarizeHealth(trend);

  const steps = ((journey.steps_json ?? []) as StepRow[]).slice().sort((a, b) => a.order - b.order);
  const checks = (journey.baseline_assertions ?? []) as CheckLike[];
  const settled = (runs ?? []).filter((r) => ["passed", "warning", "failed", "transient_recovered"].includes(r.status) && !r.awaiting_confirmation);
  const passRate = settled.length ? Math.round((settled.filter((r) => r.status === "passed" || r.status === "transient_recovered").length / settled.length) * 100) : null;

  const disabledReason =
    workspace.plan_tier === "free"
      ? "Running journeys needs a paid plan."
      : workspace.billing_status === "paused" || workspace.billing_status === "canceled"
        ? "Subscription inactive."
        : domain.is_paused_by_plan
          ? "Domain paused: over your plan's limit."
          : undefined;

  return (
    <Sheet className="space-y-4">
      <Hero shapesClassName="-top-10 -right-12 h-[210px] w-[270px] lg:block">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[14px] text-white/85">
          <a href="/dashboard" className="hover:text-white">Fleet</a>
          <ChevronRight className="h-4 w-4" />
          <a href={`/dashboard/domains/${domain.id}`} className="hover:text-white">{domain.hostname}</a>
          <ChevronRight className="h-4 w-4" />
          <span className="truncate">Journey</span>
        </nav>
        <h1 className="mt-2 truncate text-[30px] leading-tight font-semibold tracking-[-0.02em] sm:text-[40px] lg:pr-56">{journey.name}</h1>
        <p className="mt-1 truncate text-[14px] text-white/80 lg:pr-56">{journey.start_url}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-white/90">
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${journey.is_active ? "bg-mustard" : "bg-white/50"}`} aria-hidden="true" />
            {journey.is_active ? "Monitoring" : journey.paused_by_plan ? "Paused by plan limit" : "Paused"}
          </span>
          <span className="inline-flex items-center gap-1.5"><Repeat className="h-4 w-4" /> {SCHEDULE_LABELS[journey.schedule_preset] ?? journey.schedule_preset}</span>
          <span className="inline-flex items-center gap-1.5"><Globe2 className="h-4 w-4" /> {REGION_LABELS[journey.proxy_region] ?? journey.proxy_region} browser</span>
          {journey.is_active && (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" /> {new Date(journey.next_run_at).getTime() <= Date.now() ? "Next run due now" : `Next run ${timeAgo(journey.next_run_at)}`}
            </span>
          )}
          {passRate !== null && <span>{passRate}% of the last {settled.length} runs passed</span>}
        </div>
        {(canRun || canManageJourneys) && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {canRun && <RunNowButton journeyId={journey.id} disabledReason={disabledReason} />}
            {canManageJourneys && (
              <form action={setJourneyActive}>
                <input type="hidden" name="journey_id" value={journey.id} />
                <input type="hidden" name="active" value={String(!journey.is_active)} />
                <button className="rounded-full border border-white/40 px-4 py-2 text-[14px] font-medium text-white hover:bg-white/10">
                  {journey.is_active ? "Pause monitoring" : "Resume monitoring"}
                </button>
              </form>
            )}
          </div>
        )}
      </Hero>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          {(incidents ?? []).length > 0 && (
            <Panel title="Open incidents" count={(incidents ?? []).length}>
              <ul className="space-y-2.5">
                {(incidents ?? []).map((i) => (
                  <li key={i.id}>
                    <a href={`/dashboard/incidents/${i.id}`} className="flex items-start gap-3 rounded-[18px] bg-surface p-4 hover:bg-white/70">
                      <Badge value={i.severity} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold">{CATEGORY_LABELS[i.category] ?? i.category}</p>
                        <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-secondary">{i.ai_summary}</p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-forest" />
                    </a>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Card title="Last 30 days">
            <p className="mb-4 text-[14px] font-semibold text-ink-primary">{summarizeHealthLine(trendSummary)}</p>
            <HealthStrip buckets={trend} label={`${journey.name}: daily health over the last 30 days`} />
          </Card>

          <Card title="Recent runs">
            {(runs ?? []).length === 0 ? (
              <p className="text-[14px] text-ink-secondary">No runs yet. Use <strong>Run now</strong> to verify the journey, or wait for its next scheduled slot.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead className="text-[12px] text-ink-tertiary">
                    <tr>
                      <th className="pb-2 font-medium">When</th>
                      <th className="pb-2 font-medium">Trigger</th>
                      <th className="pb-2 font-medium">Result</th>
                      <th className="pb-2 font-medium">Score</th>
                      <th className="pb-2 font-medium">Duration</th>
                      <th className="pb-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {(runs ?? []).map((r) => {
                      const failed = Array.isArray(r.findings_json) ? r.findings_json.length : 0;
                      return (
                        <tr key={r.id} className="group">
                          <td className="py-2.5 text-ink-secondary"><a href={`/dashboard/runs/${r.id}`} className="hover:text-ink-primary">{timeAgo(r.created_at)}</a></td>
                          <td className="py-2.5">{RUN_TYPE_LABELS[r.run_type] ?? r.run_type}</td>
                          <td className="py-2.5">
                            {r.awaiting_confirmation ? <Badge value="confirming" /> : <Badge value={r.status} />}
                            {failed > 0 && r.status !== "transient_recovered" && <span className="ml-2 text-[12px] text-ink-tertiary">{failed} check{failed === 1 ? "" : "s"}</span>}
                          </td>
                          <td className={`py-2.5 font-semibold tabular-nums ${scoreTone(r.health_score)}`}>{r.health_score ?? "—"}</td>
                          <td className="py-2.5 tabular-nums text-ink-secondary">{r.duration_ms ? `${(r.duration_ms / 1000).toFixed(1)}s` : "—"}</td>
                          <td className="py-2.5 text-right">
                            <a href={`/dashboard/runs/${r.id}`} aria-label="Open run" className="inline-flex text-forest opacity-70 group-hover:opacity-100">
                              <ArrowUpRight className="h-4 w-4" />
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title={`Steps (${steps.length})`}>
              <ol className="space-y-3">
                <li className="flex gap-3 text-[14px]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-subtle text-[12px] font-semibold text-ink-secondary">0</span>
                  <div className="min-w-0">
                    <p className="font-medium">Open the start URL with no consent given</p>
                    <p className="truncate text-[12px] text-ink-tertiary">{journey.start_url}</p>
                  </div>
                </li>
                {steps.map((s) => (
                  <li key={s.order} className="flex gap-3 text-[14px]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest text-[12px] font-semibold text-white">{s.order}</span>
                    <div className="min-w-0">
                      <p className="font-medium">{s.natural_desc}</p>
                      <p className="truncate font-mono text-[11px] text-ink-tertiary" title={s.primary_selector}>
                        {ACTION_LABELS[s.action] ?? s.action} · {s.primary_selector}
                        {s.input_value ? ` · “${s.input_value}”` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="mt-4 text-[12px] text-ink-tertiary">
                Selectors repair themselves when the page changes. To change the steps, build a new journey with Scan site &amp; plan.
              </p>
            </Card>

            <Card title={`Checks (${checks.length})`}>
              <ul className="space-y-2.5">
                {checks.map((c, i) => (
                  <li key={i} className="flex gap-2.5 text-[14px]">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${c.forbidden ? "bg-status-critical" : "bg-forest"}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p>{describeCheck(c)}</p>
                      {c.tag_id !== "*" && <p className="font-mono text-[11px] text-ink-tertiary">{VENDOR_LABELS[c.vendor] ?? c.vendor} · {c.tag_id}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>

        <aside className="space-y-4 self-start">
          <Card title="Settings">
            {canManageJourneys ? (
              <JourneySettingsForm
                journeyId={journey.id}
                name={journey.name}
                startUrl={journey.start_url}
                schedule={journey.schedule_preset}
                region={journey.proxy_region}
              />
            ) : (
              <dl className="space-y-2 text-[14px]">
                <div><dt className="text-[12px] text-ink-tertiary">Schedule</dt><dd>{SCHEDULE_LABELS[journey.schedule_preset] ?? journey.schedule_preset}</dd></div>
                <div><dt className="text-[12px] text-ink-tertiary">Browser region</dt><dd>{REGION_LABELS[journey.proxy_region] ?? journey.proxy_region}</dd></div>
                <div><dt className="text-[12px] text-ink-tertiary">Start URL</dt><dd className="break-all">{journey.start_url}</dd></div>
                <p className="pt-1 text-[13px] text-ink-secondary">Your role can't change journey settings.</p>
              </dl>
            )}
          </Card>
          <Card>
            <p className="text-[13px] text-ink-secondary">Created {timeAgo(journey.created_at)}.</p>
            {canManageJourneys && (
              <div className="mt-3">
                <DeleteJourneyButton journeyId={journey.id} name={journey.name} />
              </div>
            )}
          </Card>
        </aside>
      </div>
    </Sheet>
  );
}
