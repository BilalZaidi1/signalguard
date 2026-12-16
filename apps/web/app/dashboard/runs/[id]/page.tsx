import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { ChevronRight, Clock, Globe2, Timer, Wand2 } from "lucide-react";
import { AutoRefresh } from "@/components/dashboard/journey-controls";
import { ArrowUpRight, Badge, Card, Hero, Sheet } from "@/components/dashboard/ui";
import { CATEGORY_LABELS, REGION_LABELS, RUN_TYPE_LABELS, VENDOR_LABELS, runHeadline, scoreTone, timeAgo } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Run · SignalGuard" };

interface Violation {
  step_order: number;
  category: string;
  severity: string;
  vendor: string;
  event_name: string;
  tag_id: string;
  message: string;
}
interface CapturedEvent {
  vendor: string;
  event_name: string;
  tag_id: string;
  endpoint_type?: string;
  event_id?: string | null;
  value?: number | null;
  currency?: string | null;
  transaction_id?: string | null;
}
interface HealRecord {
  step_order: number;
  old_primary: string;
  new_primary: string;
}

const IN_FLIGHT = new Set(["queued", "running"]);

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, workspace } = await getWorkspaceContext();

  const { data: run } = await supabase
    .from("audit_runs")
    .select("id, run_type, status, awaiting_confirmation, parent_run_id, health_score, duration_ms, created_at, consent_results, findings_json, selector_heal_log, target_url, proxy_region, public_slug, journey_id, domain_id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!run) notFound();
  // 3-state audits have their own report view.
  if (!run.journey_id && run.public_slug) redirect(`/dashboard/audit/${run.public_slug}`);

  const [{ data: journey }, { data: domain }, { data: retry }, { data: incidents }] = await Promise.all([
    run.journey_id
      ? supabase.from("journeys").select("id, name, steps_json").eq("id", run.journey_id).maybeSingle()
      : Promise.resolve({ data: null }),
    run.domain_id ? supabase.from("domains").select("id, hostname").eq("id", run.domain_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("audit_runs").select("id, status").eq("parent_run_id", run.id).order("created_at").limit(1).maybeSingle(),
    supabase
      .from("incidents")
      .select("id, severity, category, status")
      .or(`latest_run_id.eq.${run.id},first_run_id.eq.${run.id}`),
  ]);

  const steps = ((journey?.steps_json ?? []) as { order: number; natural_desc: string }[]).slice().sort((a, b) => a.order - b.order);
  const stepLabel = (order: number) =>
    order === 0 ? "Landing page, before any consent" : steps.find((s) => s.order === order)?.natural_desc ?? `Step ${order}`;

  const violations = (Array.isArray(run.findings_json) ? run.findings_json : []) as Violation[];
  const consent = (run.consent_results ?? {}) as { step_events?: Record<string, CapturedEvent[]>; console_errors?: string[] };
  const stepEvents = Object.entries(consent.step_events ?? {})
    .map(([k, v]) => ({ order: Number(k), events: Array.isArray(v) ? v : [] }))
    .filter((s) => Number.isFinite(s.order))
    .sort((a, b) => a.order - b.order);
  const consoleErrors = (consent.console_errors ?? []).filter((e) => typeof e === "string");
  const unreachable = consoleErrors.map((e) => /JOURNEY_STEP_UNREACHABLE: step (\d+)/.exec(e)).find(Boolean);
  const expired = consoleErrors.some((e) => e.startsWith("RUN_EXPIRED"));
  const heals = (Array.isArray(run.selector_heal_log) ? run.selector_heal_log : []) as HealRecord[];
  const inFlight = IN_FLIGHT.has(run.status) || run.awaiting_confirmation;

  const when = new Date(run.created_at).toLocaleString("en-GB", {
    timeZone: workspace.digest_timezone || "UTC",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const journeyHref = journey && domain ? `/dashboard/domains/${domain.id}/journeys/${journey.id}` : null;

  return (
    <Sheet className="space-y-4">
      <Hero shapesClassName="-top-10 -right-12 h-[210px] w-[270px] lg:block">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[14px] text-white/85">
          <a href="/dashboard" className="hover:text-white">Fleet</a>
          {domain && (
            <>
              <ChevronRight className="h-4 w-4" />
              <a href={`/dashboard/domains/${domain.id}`} className="hover:text-white">{domain.hostname}</a>
            </>
          )}
          {journey && journeyHref && (
            <>
              <ChevronRight className="h-4 w-4" />
              <a href={journeyHref} className="max-w-[220px] truncate hover:text-white">{journey.name}</a>
            </>
          )}
          <ChevronRight className="h-4 w-4" />
          <span>Run</span>
        </nav>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {run.awaiting_confirmation ? <Badge value="confirming" /> : <Badge value={run.status} />}
          <span className="text-[14px] text-white/85">{RUN_TYPE_LABELS[run.run_type] ?? run.run_type}</span>
        </div>
        <h1 className="mt-2 text-[30px] leading-tight font-semibold tracking-[-0.02em] sm:text-[40px] lg:pr-56">
          {runHeadline(run.status, run.awaiting_confirmation, violations.length)}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-white/90">
          <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" /> {when} ({timeAgo(run.created_at)})</span>
          <span className="inline-flex items-center gap-1.5"><Globe2 className="h-4 w-4" /> {REGION_LABELS[run.proxy_region] ?? run.proxy_region} browser</span>
          {run.duration_ms ? <span className="inline-flex items-center gap-1.5"><Timer className="h-4 w-4" /> {(run.duration_ms / 1000).toFixed(1)}s</span> : null}
          {run.health_score != null && <span className="rounded-full bg-white px-2.5 py-0.5 text-[13px] font-semibold text-ink-primary">{run.health_score}/100</span>}
        </div>
        <div className="mt-4"><AutoRefresh active={inFlight} /></div>
      </Hero>

      <Card title="What this means">
        <div className="space-y-3 text-[14px] leading-relaxed text-ink-secondary">
          <Explanation
            status={run.status}
            awaiting={run.awaiting_confirmation}
            runType={run.run_type}
            createdAt={run.created_at}
            unreachableStep={unreachable ? Number(unreachable[1]) : null}
            expired={expired}
            stepLabel={stepLabel}
            domainId={domain?.id ?? null}
            journeyHref={journeyHref}
          />
          {retry && (
            <p>
              Confirmation re-run: <a className="font-semibold text-forest underline" href={`/dashboard/runs/${retry.id}`}>{retry.status === "queued" ? "waiting to start" : retry.status.replace(/_/g, " ")}</a>
            </p>
          )}
          {run.parent_run_id && (
            <p>
              This re-ran <a className="font-semibold text-forest underline" href={`/dashboard/runs/${run.parent_run_id}`}>the first run</a> in a clean browser to confirm its result.
            </p>
          )}
          {(incidents ?? []).length > 0 && (
            <ul className="space-y-2 pt-1">
              {(incidents ?? []).map((i) => (
                <li key={i.id}>
                  <a href={`/dashboard/incidents/${i.id}`} className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 font-medium text-ink-primary ring-1 ring-border-hairline hover:bg-subtle">
                    <Badge value={i.severity} /> {CATEGORY_LABELS[i.category] ?? i.category} · {i.status}
                    <ArrowUpRight className="h-4 w-4 text-forest" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {violations.length > 0 && (
        <Card title={`Failed checks (${violations.length})`}>
          <ul className="divide-y divide-border-hairline">
            {violations.map((v, i) => (
              <li key={i} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
                <Badge value={v.severity} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">{CATEGORY_LABELS[v.category] ?? v.category}: {VENDOR_LABELS[v.vendor] ?? v.vendor} {v.event_name}</p>
                  <p className="mt-0.5 text-[13px] text-ink-secondary">{v.message}</p>
                  <p className="mt-0.5 text-[12px] text-ink-tertiary">{v.step_order === 0 ? stepLabel(0) : `Step ${v.step_order} · ${stepLabel(v.step_order)}`}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {stepEvents.length > 0 && (
        <Card title="Tracking captured at each step">
          <ol className="space-y-4">
            {stepEvents.map((s) => (
              <li key={s.order}>
                <p className="text-[14px] font-semibold">
                  <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-forest text-[11px] text-white">{s.order}</span>
                  {stepLabel(s.order)}
                </p>
                {s.events.length === 0 ? (
                  <p className="mt-1 pl-8 text-[13px] text-ink-tertiary">No tracking requests.</p>
                ) : (
                  <ul className="mt-2 flex flex-wrap gap-2 pl-8">
                    {s.events.map((e, i) => (
                      <li key={i} className="rounded-[12px] bg-well px-3 py-2 text-[13px]">
                        <span className="font-semibold">{VENDOR_LABELS[e.vendor] ?? e.vendor}</span> {e.event_name}
                        <span className="block font-mono text-[11px] text-ink-tertiary">
                          {e.tag_id}
                          {e.value != null ? ` · ${e.value}${e.currency ? ` ${e.currency}` : ""}` : ""}
                          {e.event_id ? " · event_id" : ""}
                          {e.endpoint_type === "first_party_sgtm" ? " · server-side GTM" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {(heals.length > 0 || consoleErrors.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {heals.length > 0 && (
            <Card title="Selectors repaired automatically">
              <ul className="space-y-3">
                {heals.map((h, i) => (
                  <li key={i} className="text-[13px]">
                    <p className="flex items-center gap-1.5 font-medium"><Wand2 className="h-4 w-4 text-forest" /> Step {h.step_order}: {stepLabel(h.step_order)}</p>
                    <p className="mt-1 font-mono text-[11px] text-ink-tertiary line-through">{h.old_primary}</p>
                    <p className="font-mono text-[11px] text-ink-primary">{h.new_primary}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[12px] text-ink-tertiary">The journey now uses the repaired selectors.</p>
            </Card>
          )}
          {consoleErrors.length > 0 && (
            <Card title={`Browser console errors (${consoleErrors.length})`}>
              <ul className="max-h-64 space-y-1.5 overflow-y-auto">
                {consoleErrors.slice(0, 25).map((e, i) => (
                  <li key={i} className="break-words font-mono text-[11px] text-ink-secondary">{e}</li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      <p className="px-1 text-[12px] text-ink-tertiary">
        Target <span className="font-mono">{run.target_url}</span> · run <span className="font-mono">{run.id.slice(0, 8)}</span>
        {run.health_score != null && <> · score <span className={`font-semibold ${scoreTone(run.health_score)}`}>{run.health_score}</span></>}
      </p>
    </Sheet>
  );
}

function Explanation(props: {
  status: string;
  awaiting: boolean;
  runType: string;
  createdAt: string;
  unreachableStep: number | null;
  expired: boolean;
  stepLabel: (order: number) => string;
  domainId: string | null;
  journeyHref: string | null;
}) {
  const link = (href: string | null, text: string) =>
    href ? <a className="font-semibold text-forest underline" href={href}>{text}</a> : <strong>{text}</strong>;

  if (props.awaiting) {
    return (
      <p>
        This run failed. Before alerting anyone, SignalGuard runs the journey again in a clean browser about 60 seconds later. If the re-run fails too, an incident opens with a fix ticket and alerts go out. If it passes, the first failure is treated as a blip.
      </p>
    );
  }
  switch (props.status) {
    case "queued": {
      const stale = Date.now() - new Date(props.createdAt).getTime() > 15 * 60_000;
      return stale ? (
        <p>This run hasn't started after 15 minutes. The browser pool is probably at its limit; the run is retried automatically, and the next scheduled run goes ahead as normal.</p>
      ) : (
        <p>Waiting for a free browser. Runs usually start within a minute and take 30–90 seconds.</p>
      );
    }
    case "running":
      return <p>A browser is replaying the journey now and recording every tracking request.</p>;
    case "passed":
      return <p>Every locked check passed: the expected events fired with the right parameters, and nothing fired before consent.</p>;
    case "warning":
    case "failed":
      return props.runType === "confirmation_retry" ? (
        <p>The failure was confirmed on a clean re-run. Confirmed failures open an incident with an AI fix ticket and alert your team by Slack and email.</p>
      ) : (
        <p>The checks below failed. {props.status === "failed" ? "Critical failures" : "Warnings"} are confirmed by a second run before anyone is alerted.</p>
      );
    case "transient_recovered":
      return <p>This run failed, but the re-run 60 seconds later passed, so no alert was sent. One-off failures like this are usually slow-loading tags or a brief site problem. If it keeps happening, check the journey's recent runs.</p>;
    case "waf_blocked":
      return (
        <p>
          The site showed a bot-protection challenge (Cloudflare, Shopify or a similar firewall) instead of the page, so nothing could be checked. Nothing is wrong with your tracking. To fix it, {link(props.domainId ? `/dashboard/domains/${props.domainId}#bot-protection` : null, "allowlist SignalGuard's browser")} with a custom User-Agent or secret header.
        </p>
      );
    case "blocked_oos":
      return (
        <p>
          The product in this journey was out of stock, so the run stopped before checkout instead of reporting a false failure. {link(props.journeyHref, "Change the start URL")} to a product that's in stock.
        </p>
      );
    case "error":
      if (props.expired) {
        return <p>No browser was free to run this within 3 hours (the browser pool was at its limit), so it was skipped. This says nothing about your tracking; the next scheduled run goes ahead as normal.</p>;
      }
      return props.unreachableStep != null ? (
        <p>
          Step {props.unreachableStep} (“{props.stepLabel(props.unreachableStep)}”) couldn't be found on the page, even after automatic selector repair. The page has probably been redesigned. Build a new journey with <strong>Scan site &amp; plan</strong> and delete this one, or check that the page still works.
        </p>
      ) : (
        <p>The browser hit an error before the journey finished, so this run says nothing about your tracking. The next scheduled run tries again.</p>
      );
    default:
      return <p>Status: {props.status.replace(/_/g, " ")}.</p>;
  }
}
