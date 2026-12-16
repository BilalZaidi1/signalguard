import { notFound } from "next/navigation";
import { ChevronRight, Clock, Plus, ScanSearch } from "lucide-react";
import { PLAN_LIMITS, buildDailyHealth, deniedMessage, isPermission, summarizeHealth, type DailyHealthRow } from "@signalguard/core";
import { deleteDomain, setJourneyActive } from "@/app/dashboard/actions";
import { BotProtectionForm, DeployTokenForm, StatusPageForm } from "@/components/dashboard/forms";
import { ConfirmAction } from "@/components/dashboard/team";
import { HealthStrip } from "@/components/charts/HealthStrip";
import { summarizeHealthLine } from "@/lib/health-format";
import { ArrowUpRight, Badge, Card, EmptyState, Hero, Panel, ProgressBar, Sheet, primaryButton, whiteButton } from "@/components/dashboard/ui";
import { CATEGORY_LABELS, RUN_TYPE_LABELS, SCHEDULE_LABELS, scoreTone, timeAgo } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";

function ReadOnly({ children }: { children: React.ReactNode }) {
  return <p className="text-[14px] text-ink-secondary">{children}</p>;
}

export default async function DomainPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ denied?: string }> }) {
  const { id } = await params;
  const { denied } = await searchParams;
  const ctx = await getWorkspaceContext();
  const { supabase, workspace } = ctx;
  const canManageDomain = ctx.can("domains.manage");
  const canDeleteDomain = ctx.can("domains.delete");
  const canManageJourneys = ctx.can("journeys.manage");
  const canRun = ctx.can("journeys.run");
  const canManageStatus = ctx.can("status_pages.manage");
  const plan = PLAN_LIMITS[workspace.plan_tier];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://signalguard.dev";

  const { data: domain } = await supabase
    .from("domains")
    .select("id, hostname, last_health_score, last_verified_at, is_paused_by_plan, public_status_enabled, public_status_slug, status_passcode_hash, webhook_token_hash, custom_user_agent, custom_header_key")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!domain) notFound();

  const [{ data: journeys }, { data: runs }, { data: incidents }, { data: healthRows }] = await Promise.all([
    supabase.from("journeys").select("id, name, start_url, schedule_preset, is_active, paused_by_plan, next_run_at").eq("domain_id", id).order("created_at"),
    supabase.from("audit_runs").select("id, run_type, status, awaiting_confirmation, health_score, duration_ms, created_at, journey_id, public_slug").eq("domain_id", id).order("created_at", { ascending: false }).limit(15),
    supabase.from("incidents").select("id, severity, category, status, ai_summary, created_at").eq("domain_id", id).neq("status", "resolved").order("created_at", { ascending: false }),
    supabase.rpc("domain_daily_health", { p_domain_id: id, p_days: 30 }),
  ]);
  const trend = buildDailyHealth((healthRows ?? []) as DailyHealthRow[], { days: 30 });
  const trendSummary = summarizeHealth(trend);
  const score = domain.last_health_score;

  return (
    <Sheet className="space-y-4">
      {denied && isPermission(denied) && (
        <p role="status" className="rounded-[18px] bg-status-warning-bg px-4 py-3 text-[13px] text-status-warning">{deniedMessage(denied)}</p>
      )}
      <Hero shapesClassName="-top-10 -right-12 h-[210px] w-[270px] lg:block">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[14px] text-white/85">
          <a href="/dashboard" className="hover:text-white">Fleet</a>
          <ChevronRight className="h-4 w-4" />
          <span className="truncate">{domain.hostname}</span>
        </nav>
        <h1 className="mt-2 truncate pr-0 text-[34px] lg:pr-56 leading-tight font-semibold tracking-[-0.02em] sm:text-[46px]">{domain.hostname}</h1>
        <p className="mt-2 max-w-xl text-[15px] text-white/85">
          {(journeys ?? []).length} journey{(journeys ?? []).length === 1 ? "" : "s"} replaying the funnel and checking every pixel across Pre-Consent, Reject All and Accept All.
          {domain.is_paused_by_plan && " Paused: over the plan's domain limit."}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-3">
            <div className="w-40"><ProgressBar value={score ?? 0} tone="mustard" track="bg-white" /></div>
            <span className="text-[14px] font-medium">{score == null ? "Not verified yet" : `${score}/100 health`}</span>
          </div>
          <span className="flex items-center gap-1.5 text-[14px] text-white/85">
            <Clock className="h-4 w-4" /> Verified {timeAgo(domain.last_verified_at)}
          </span>
          {canRun && (
            <a href={`/dashboard/audit?url=${encodeURIComponent(`https://${domain.hostname}`)}`} className={whiteButton}>
              <ScanSearch className="h-4 w-4" /> Run 3-state audit
            </a>
          )}
        </div>
      </Hero>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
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
                      {i.status === "muted" && <Badge value="muted" />}
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-forest" />
                    </a>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Card title="Last 30 days">
            <p className="mb-4 text-[14px] text-ink-secondary">
              <span className="font-semibold text-ink-primary">{summarizeHealthLine(trendSummary)}</span>
              {trendSummary.runs > 0 && " across all journeys. Each bar is one day."}
            </p>
            <HealthStrip buckets={trend} label={`${domain.hostname}: daily health over the last 30 days`} />
          </Card>

          <Card title="Recent runs">
            {(runs ?? []).length === 0 ? (
              <p className="text-[14px] text-ink-secondary">No runs yet. Save a journey and its first run appears here.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead className="text-[12px] font-medium text-ink-tertiary">
                    <tr><th className="pb-2 font-medium">When</th><th className="pb-2 font-medium">Type</th><th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium">Score</th><th className="pb-2 font-medium">Duration</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {(runs ?? []).map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 text-ink-secondary">
                          <a className="hover:text-ink-primary hover:underline" href={r.journey_id || !r.public_slug ? `/dashboard/runs/${r.id}` : `/dashboard/audit/${r.public_slug}`}>{timeAgo(r.created_at)}</a>
                        </td>
                        <td className="py-2.5">{RUN_TYPE_LABELS[r.run_type] ?? r.run_type}</td>
                        <td className="py-2.5">{r.awaiting_confirmation ? <Badge value="confirming" /> : <Badge value={r.status} />}</td>
                        <td className={`py-2.5 font-semibold tabular-nums ${scoreTone(r.health_score)}`}>{r.health_score ?? "—"}</td>
                        <td className="py-2.5 text-ink-secondary tabular-nums">{r.duration_ms ? `${(r.duration_ms / 1000).toFixed(1)}s` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card title="Deploy webhook">
              {plan.deployWebhooks && canManageDomain ? (
                <DeployTokenForm domainId={domain.id} hasToken={Boolean(domain.webhook_token_hash)} appUrl={appUrl} />
              ) : plan.deployWebhooks ? (
                <ReadOnly>{domain.webhook_token_hash ? "A deploy webhook is set up for this domain." : "No deploy webhook yet."} Your role can't change it.</ReadOnly>
              ) : (
                <p className="text-[14px] text-ink-secondary">Re-verify tracking after every deploy. Available on <a className="font-semibold text-forest underline" href="/dashboard/billing">Agency and Scale</a>.</p>
              )}
            </Card>
            <Card title="Client status page">
              {plan.statusPages && !canManageStatus ? (
                <ReadOnly>
                  {domain.public_status_enabled && domain.public_status_slug ? (
                    <>Live at <a className="font-medium text-forest underline" href={`/status/${workspace.slug}/${domain.public_status_slug}`}>/status/{workspace.slug}/{domain.public_status_slug}</a>.</>
                  ) : (
                    "Not published."
                  )}{" "}
                  Your role can't change it.
                </ReadOnly>
              ) : plan.statusPages ? (
                <StatusPageForm
                  domainId={domain.id}
                  enabled={domain.public_status_enabled}
                  slug={domain.public_status_slug}
                  hasPasscode={Boolean(domain.status_passcode_hash)}
                  defaultSlug={domain.hostname.replace(/^www\./, "").split(".")[0] ?? "client"}
                />
              ) : null}
              {plan.statusPages && canManageStatus ? (
                <p className="mt-3 text-[12px] text-ink-tertiary">
                  {workspace.brand_logo_url ? "Your logo shows at the top of the page." : <>Add your logo in <a href="/dashboard/settings" className="font-medium text-forest underline">Settings</a> to brand the page.</>}
                </p>
              ) : plan.statusPages ? null : (
                <p className="text-[14px] text-ink-secondary">Share a branded, read-only health page with clients. Available on <a className="font-semibold text-forest underline" href="/dashboard/billing">Agency and Scale</a>.</p>
              )}
            </Card>
          </div>

          <section id="bot-protection" className="scroll-mt-6">
            <Card title="Bot protection">
              {canManageDomain ? (
                <BotProtectionForm
                  domainId={domain.id}
                  userAgent={domain.custom_user_agent}
                  headerKey={domain.custom_header_key}
                  canGenerate={plan.activeJourneys > 0}
                />
              ) : (
                <ReadOnly>
                  {domain.custom_header_key ? "An allowlist header is set up, so the store's firewall can let SignalGuard through." : "No allowlist header is set up."} Your role can't change it.
                </ReadOnly>
              )}
            </Card>
          </section>

          {canDeleteDomain && (
            <div className="px-1">
              <ConfirmAction
                action={deleteDomain}
                fields={{ domain_id: domain.id }}
                label={`Remove ${domain.hostname} and its history`}
                confirmLabel="Remove permanently"
                prompt={`Remove ${domain.hostname}? Its journeys, run history, incidents and status page are deleted. This can't be undone.`}
              />
            </div>
          )}
        </div>

        <aside className="space-y-3 self-start rounded-[var(--radius-tile)] bg-well p-3 sm:p-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[17px] font-semibold">Journeys</h2>
            {canManageJourneys && (
              <a href={`/dashboard/domains/${domain.id}/journeys/new`} className={primaryButton}>
                <Plus className="h-4 w-4" /> New journey
              </a>
            )}
          </div>
          {(journeys ?? []).length === 0 ? (
            <EmptyState title="No journeys yet" body="A journey replays Add to Cart and Checkout on a schedule and checks every pixel's parameters." />
          ) : (
            <ol className="space-y-2.5">
              {(journeys ?? []).map((j, idx) => (
                <li key={j.id} className={`rounded-[18px] p-3.5 ${j.is_active ? "bg-mustard text-ink-primary" : "border border-border-strong bg-surface/60"}`}>
                  <div className="flex items-start gap-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold ${j.is_active ? "border-ink-primary/30" : "border-border-strong text-ink-secondary"}`}>
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <a href={`/dashboard/domains/${domain.id}/journeys/${j.id}`} className="block truncate text-[15px] font-semibold hover:underline">{j.name}</a>
                      <p className={`truncate text-[12px] ${j.is_active ? "text-ink-primary/70" : "text-ink-tertiary"}`}>{j.start_url}</p>
                      <p className={`mt-1 text-[12px] ${j.is_active ? "text-ink-primary/80" : "text-ink-tertiary"}`}>
                        {SCHEDULE_LABELS[j.schedule_preset] ?? j.schedule_preset} · {j.is_active ? (new Date(j.next_run_at).getTime() <= Date.now() ? "next run due now" : `next run ${timeAgo(j.next_run_at)}`) : j.paused_by_plan ? "paused by plan limit" : "paused"}
                      </p>
                    </div>
                    {canManageJourneys && (
                      <form action={setJourneyActive}>
                        <input type="hidden" name="journey_id" value={j.id} />
                        <input type="hidden" name="active" value={String(!j.is_active)} />
                        <button className="rounded-full bg-white/80 px-3 py-1 text-[12px] font-medium text-ink-primary hover:bg-white">
                          {j.is_active ? "Pause" : "Resume"}
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </Sheet>
  );
}
