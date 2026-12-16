import { cookies } from "next/headers";
import { Activity, AlertTriangle, Check, Globe, Plus, ScanSearch } from "lucide-react";
import { PLAN_LIMITS, normalizeHostname } from "@signalguard/core";
import { AddDomainForm } from "@/components/dashboard/forms";
import {
  ArrowUpRight,
  Badge,
  EmptyState,
  Hero,
  PageHeader,
  Panel,
  ProgressBar,
  SegmentedBar,
  Sheet,
  StatTile,
  ViewAll,
  primaryButton,
  whiteButton,
} from "@/components/dashboard/ui";
import { isEmailConfigured } from "@/lib/email";
import { CATEGORY_LABELS, timeAgo } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";

interface DomainRow {
  id: string;
  hostname: string;
  last_health_score: number | null;
  last_verified_at: string | null;
  is_paused_by_plan: boolean;
  journeys: { count: number }[];
}

interface RunRow {
  domain_id: string | null;
  health_score: number | null;
  created_at: string;
}

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Calendar date parts of `d` in the workspace's time zone. */
function zonedParts(d: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { key: `${p.year}-${p.month}-${p.day}`, day: Number(p.day), weekday: p.weekday as string };
}

function firstName(workspaceName: string, email: string | undefined) {
  const local = (email ?? "").split("@")[0]?.split(/[._-]/)[0] ?? "";
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : workspaceName;
}

export default async function FleetPage({ searchParams }: { searchParams: Promise<{ add?: string; joined?: string }> }) {
  const ctx = await getWorkspaceContext();
  const { supabase, user, workspace } = ctx;
  const canAddDomain = ctx.can("domains.manage");
  const canRun = ctx.can("journeys.run");
  const { add, joined } = await searchParams;
  const pendingHost = normalizeHostname(add ?? (await cookies()).get("sg_add_domain")?.value ?? "") ?? undefined;
  const plan = PLAN_LIMITS[workspace.plan_tier];
  const tz = workspace.digest_timezone || "UTC";
  const since = new Date(Date.now() - 7 * DAY_MS).toISOString();

  const [{ data: domainData }, { data: incidentData }, { data: runData }, { count: passedJourneyRuns }] = await Promise.all([
    supabase
      .from("domains")
      .select("id, hostname, last_health_score, last_verified_at, is_paused_by_plan, journeys(count)")
      .eq("workspace_id", workspace.id)
      .order("hostname"),
    supabase
      .from("incidents")
      .select("id, domain_id, severity, category, created_at, domains(hostname)")
      .eq("workspace_id", workspace.id)
      .eq("status", "open")
      .order("created_at", { ascending: false }),
    supabase
      .from("audit_runs")
      .select("domain_id, health_score, created_at")
      .eq("workspace_id", workspace.id)
      .neq("run_type", "free_audit")
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(1000),
    supabase
      .from("audit_runs")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspace.id)
      .not("journey_id", "is", null)
      .in("status", ["passed", "warning", "failed", "transient_recovered"]),
  ]);

  const domains = (domainData ?? []) as DomainRow[];
  const incidents = (incidentData ?? []) as unknown as {
    id: string; domain_id: string; severity: "critical" | "warning"; category: string; created_at: string; domains: { hostname: string } | null;
  }[];
  const runs = (runData ?? []) as RunRow[];

  const activeCount = domains.filter((d) => !d.is_paused_by_plan).length;
  const atLimit = activeCount >= plan.domains;
  const scored = domains.filter((d) => d.last_health_score != null);
  const avgHealth = scored.length ? Math.round(scored.reduce((s, d) => s + (d.last_health_score ?? 0), 0) / scored.length) : null;
  const healthyCount = scored.filter((d) => (d.last_health_score ?? 0) >= 90).length;
  const critical = incidents.filter((i) => i.severity === "critical").length;
  const openByDomain = new Map<string, number>();
  for (const i of incidents) openByDomain.set(i.domain_id, (openByDomain.get(i.domain_id) ?? 0) + 1);

  // Last 10 run scores per domain, for the card sparkbars.
  const recentByDomain = new Map<string, number[]>();
  for (const r of runs) {
    if (!r.domain_id || r.health_score == null) continue;
    const list = recentByDomain.get(r.domain_id) ?? [];
    list.push(r.health_score);
    recentByDomain.set(r.domain_id, list.slice(-10));
  }

  // This week (Mon–Sun) in the workspace time zone, with run counts per day.
  const now = new Date();
  const today = zonedParts(now, tz);
  const todayIdx = Math.max(0, WEEKDAYS.indexOf(today.weekday));
  const week = WEEKDAYS.map((label, i) => {
    const d = new Date(now.getTime() + (i - todayIdx) * DAY_MS);
    const parts = zonedParts(d, tz);
    return { label, day: parts.day, key: parts.key, isToday: i === todayIdx, runs: 0 };
  });
  const weekIndex = new Map(week.map((w, i) => [w.key, i]));
  for (const r of runs) {
    const i = weekIndex.get(zonedParts(new Date(r.created_at), tz).key);
    if (i !== undefined) week[i]!.runs++;
  }
  const weekRuns = week.reduce((s, w) => s + w.runs, 0);

  // Getting started: signup → first verified journey is the activation metric.
  const firstDomain = domains[0];
  const domainWithoutJourney = domains.find((d) => (d.journeys[0]?.count ?? 0) === 0);
  const hasJourney = domains.some((d) => (d.journeys[0]?.count ?? 0) > 0);
  const alertsReady = Boolean(workspace.slack_webhook_url_enc) || (workspace.email_alerts_enabled !== false && isEmailConfigured());
  const setupSteps = [
    { done: domains.length > 0, title: "Add your first domain", body: "The store or client site you want monitored.", href: "#add-domain" },
    {
      done: hasJourney,
      title: "Build a checkout journey",
      body: "Scan the site and let SignalGuard plan the steps.",
      href: domainWithoutJourney ?? firstDomain ? `/dashboard/domains/${(domainWithoutJourney ?? firstDomain)!.id}/journeys/new` : "#add-domain",
    },
    { done: alertsReady, title: "Choose where alerts go", body: "Connect Slack, or check email alerts.", href: "/dashboard/settings" },
    {
      done: (passedJourneyRuns ?? 0) > 0,
      title: "See the first verified run",
      body: "Use Run now on a journey, or wait for its first slot.",
      href: firstDomain ? `/dashboard/domains/${firstDomain.id}` : "#add-domain",
    },
  ];
  const setupDone = setupSteps.filter((x) => x.done).length;
  const monthDay = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "long", day: "numeric" }).format(now);

  return (
    <div>
      {joined && (
        <p role="status" className="mb-3 rounded-[16px] bg-status-healthy-bg px-4 py-3 text-[14px] text-status-healthy">
          You joined {workspace.name}. Its domains, journeys and incidents are below.
        </p>
      )}
      <PageHeader eyebrow="Welcome back," title={firstName(workspace.name, user.email)} />

      <Sheet>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          {/* Left column */}
          <div className="min-w-0 space-y-4">
            <Hero>
              {plan.domains === 0 ? (
                <>
                  <h2 className="max-w-md text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] sm:text-[32px]">
                    {pendingHost ? `Start monitoring ${pendingHost}.` : "Start monitoring your checkout funnels."}
                  </h2>
                  <p className="mt-3 max-w-md text-[15px] text-white/85">
                    Daily journey runs, Slack alerts and the Monday digest start on the Site plan. Free 3-state audits stay unlimited.
                  </p>
                  <a href="/dashboard/billing" className={`${whiteButton} mt-6`}>Choose a plan</a>
                </>
              ) : (
                <>
                  <h2 className="max-w-md text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] sm:text-[32px]">
                    Every pixel verified,
                    <br />
                    in every consent state.
                  </h2>
                  <p className="mt-3 max-w-md text-[15px] text-white/85">
                    {weekRuns > 0
                      ? `${weekRuns} monitoring run${weekRuns === 1 ? "" : "s"} across your fleet in the last 7 days.`
                      : "Add a domain and a checkout journey to start daily monitoring."}
                  </p>
                  <a href="/dashboard/audit" className={`${whiteButton} mt-6`}>
                    <ScanSearch className="h-4 w-4" /> Run a 3-state audit
                  </a>
                </>
              )}
            </Hero>

            <div className="grid gap-3 sm:grid-cols-3">
              <StatTile
                color="mustard"
                icon={<Globe className="h-[18px] w-[18px]" />}
                label="Domains"
                value={activeCount}
                pill={`of ${plan.domains}`}
                caption={`Monitored on the ${plan.label} plan`}
              />
              <StatTile
                color="sky"
                icon={<Activity className="h-[18px] w-[18px]" />}
                label="Fleet health"
                value={avgHealth ?? "—"}
                pill={scored.length ? `${healthyCount}/${scored.length} healthy` : undefined}
                caption={scored.length ? "Average score across domains" : "No verified runs yet"}
              />
              <StatTile
                color="violet"
                icon={<AlertTriangle className="h-[18px] w-[18px]" />}
                label="Open incidents"
                value={incidents.length}
                pill={critical ? `${critical} critical` : undefined}
                caption={incidents.length ? "Confirmed by a clean re-run" : "All funnels passing"}
                href="/dashboard/incidents"
              />
            </div>

            {plan.domains > 0 && setupDone < setupSteps.length && (
              <Panel title="Get set up" count={`${setupDone} of ${setupSteps.length}`}>
                <ol className="grid gap-2.5 sm:grid-cols-2">
                  {setupSteps.map((step, i) => (
                    <li key={step.title}>
                      <a
                        href={step.href}
                        className={`flex items-start gap-3 rounded-[18px] p-4 transition-colors ${step.done ? "bg-surface/60" : "bg-surface hover:bg-white/70"}`}
                      >
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${
                            step.done ? "bg-forest text-white" : "border border-border-strong text-ink-secondary"
                          }`}
                        >
                          {step.done ? <Check className="h-4 w-4" /> : i + 1}
                        </span>
                        <span className="min-w-0">
                          <span className={`block text-[15px] font-semibold ${step.done ? "text-ink-tertiary line-through" : ""}`}>{step.title}</span>
                          <span className="block text-[13px] text-ink-secondary">{step.body}</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ol>
              </Panel>
            )}

            {plan.domains > 0 && (
              <Panel title="Monitored domains" count={`${domains.length} domain${domains.length === 1 ? "" : "s"}`}>
                {canAddDomain && (
                <div id="add-domain" className="mb-3 scroll-mt-6">
                  <AddDomainForm disabled={atLimit} defaultHostname={pendingHost} />
                  {atLimit && (
                    <p className="mt-2 px-1 text-[13px] text-ink-secondary">
                      Domain limit reached. <a href="/dashboard/billing" className="font-semibold text-forest underline">Upgrade</a> to add more.
                    </p>
                  )}
                </div>
                )}
                {domains.length === 0 ? (
                  <EmptyState title="No domains yet" body={canAddDomain ? "Add a client or store domain above, then set up its checkout journey." : "Domains your team adds will appear here."} />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 min-[1800px]:grid-cols-4">
                    {domains.map((d) => (
                      <DomainCard key={d.id} d={d} open={openByDomain.get(d.id) ?? 0} recent={recentByDomain.get(d.id) ?? []} />
                    ))}
                  </div>
                )}
              </Panel>
            )}
          </div>

          {/* Right column */}
          <aside className="space-y-4 rounded-[var(--radius-tile)] bg-well p-3 sm:p-4">
            <div className="rounded-full bg-surface p-1 text-center text-[15px] font-medium">
              <span className="block rounded-full bg-forest py-2 text-white">This week</span>
            </div>
            <div className="px-1">
              <p className="text-[34px] leading-tight font-semibold tracking-[-0.02em]">{monthDay}</p>
              <p className="text-[13px] text-ink-secondary">
                {weekRuns} run{weekRuns === 1 ? "" : "s"} this week · {tz.replace(/_/g, " ")}
              </p>
            </div>
            <WeekStrip week={week} />
            <div className="flex items-center justify-between gap-2 px-1">
              {canRun ? (
                <a href="/dashboard/audit" className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-primary hover:text-forest">
                  <ScanSearch className="h-4 w-4" /> Run an audit
                </a>
              ) : (
                <span />
              )}
              {plan.domains > 0 && canAddDomain && (
                <a href="#add-domain" className={primaryButton}>
                  <Plus className="h-4 w-4" /> Add domain
                </a>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between px-1">
                <h2 className="text-[17px] font-semibold">Open incidents</h2>
                <ViewAll href="/dashboard/incidents" />
              </div>
              {incidents.length === 0 ? (
                <div className="rounded-[18px] bg-surface p-4 text-[14px] text-ink-secondary">No open incidents. Every monitored funnel is passing.</div>
              ) : (
                <ul className="space-y-2.5">
                  {incidents.slice(0, 4).map((i) => (
                    <li key={i.id}>
                      <a href={`/dashboard/incidents/${i.id}`} className="block rounded-[18px] bg-surface p-4 transition-colors hover:bg-white/70">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[14px] font-semibold">{CATEGORY_LABELS[i.category] ?? i.category}</p>
                            <p className="mt-0.5 truncate text-[13px] text-ink-tertiary">
                              {i.domains?.hostname} · opened {timeAgo(i.created_at)}
                            </p>
                          </div>
                          <ArrowUpRight className="h-4 w-4 shrink-0 text-forest" />
                        </div>
                        <div className="mt-3 flex items-center gap-3">
                          <div className="flex-1">
                            <SegmentedBar segments={3} filled={i.severity === "critical" ? 3 : 2} tone={i.severity === "critical" ? "coral" : "mustard"} />
                          </div>
                          <Badge value={i.severity} />
                        </div>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </Sheet>
    </div>
  );
}

function DomainCard({ d, open, recent }: { d: DomainRow; open: number; recent: number[] }) {
  const score = d.last_health_score;
  const tone = score == null ? "forest" : score >= 90 ? "forest" : score >= 60 ? "mustard" : "coral";
  const bars = recent.length ? recent : [];
  return (
    <a href={`/dashboard/domains/${d.id}`} className="flex flex-col rounded-[18px] bg-surface p-4 transition-transform hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate text-[16px] font-semibold">{d.hostname}</p>
        {d.is_paused_by_plan ? <Badge value="paused" /> : open > 0 ? <Badge value={`${open} open`} tone="critical" /> : null}
      </div>
      <p className="mt-0.5 text-[13px] text-ink-tertiary">
        {d.journeys[0]?.count ?? 0} journey{(d.journeys[0]?.count ?? 0) === 1 ? "" : "s"} · verified {timeAgo(d.last_verified_at)}
      </p>

      <div className="my-4 flex h-[72px] items-end gap-1.5" aria-label="Recent run scores">
        {bars.length === 0 ? (
          <div className="flex h-full w-full items-center justify-center rounded-[14px] bg-subtle text-[12px] text-ink-tertiary">No runs yet</div>
        ) : (
          bars.map((s, i) => (
            <span
              key={i}
              title={`${s}/100`}
              className={`flex-1 rounded-full ${s >= 90 ? "bg-sage" : s >= 60 ? "bg-mustard" : "bg-coral"}`}
              style={{ height: `${Math.max(12, s)}%` }}
            />
          ))
        )}
      </div>

      <div className="mt-auto">
        <ProgressBar value={score ?? 0} tone={tone} />
        <p className="mt-1.5 text-[13px] font-medium text-ink-secondary">{score == null ? "Not verified yet" : `${score}/100 health`}</p>
      </div>
    </a>
  );
}

function WeekStrip({ week }: { week: { label: string; day: number; isToday: boolean; runs: number }[] }) {
  return (
    <div>
      <div className="grid grid-cols-7 text-center text-[13px] text-ink-secondary">
        {week.map((w) => (
          <span key={w.label} className={w.isToday ? "font-semibold text-ink-primary" : ""}>{w.label}</span>
        ))}
      </div>
      <div className="relative mt-2">
        <svg viewBox="0 0 700 64" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <path d="M0 14 Q350 -12 700 14 L700 64 Q350 38 0 64 Z" className="fill-sage" />
        </svg>
        <div className="relative grid h-16 grid-cols-7 items-center text-center">
          {week.map((w) => (
            <div key={w.label} className="flex flex-col items-center" title={`${w.runs} run${w.runs === 1 ? "" : "s"}`}>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full text-[14px] font-semibold ${
                  w.isToday ? "bg-white text-ink-primary shadow-sm" : "text-white"
                }`}
              >
                {w.day}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1.5 grid grid-cols-7 text-center text-[11px] text-ink-tertiary tabular-nums">
        {week.map((w) => (
          <span key={w.label}>{w.runs ? `${w.runs} run${w.runs === 1 ? "" : "s"}` : "·"}</span>
        ))}
      </div>
    </div>
  );
}
