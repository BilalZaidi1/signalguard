import { notFound } from "next/navigation";
import { PLAN_LIMITS } from "@signalguard/core";
import { deleteDomain, setJourneyActive } from "@/app/dashboard/actions";
import { DeployTokenForm, StatusPageForm } from "@/components/dashboard/forms";
import { Badge, Card, EmptyState, PageHeader, primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { CATEGORY_LABELS, scoreTone, timeAgo } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";

export default async function DomainPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, workspace } = await getWorkspaceContext();
  const plan = PLAN_LIMITS[workspace.plan_tier];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://signalguard.dev";

  const { data: domain } = await supabase
    .from("domains")
    .select("id, hostname, last_health_score, last_verified_at, is_paused_by_plan, public_status_enabled, public_status_slug, status_passcode_hash, webhook_token_hash")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!domain) notFound();

  const [{ data: journeys }, { data: runs }, { data: incidents }] = await Promise.all([
    supabase.from("journeys").select("id, name, start_url, schedule_preset, is_active, next_run_at").eq("domain_id", id).order("created_at"),
    supabase.from("audit_runs").select("id, run_type, status, health_score, duration_ms, created_at").eq("domain_id", id).order("created_at", { ascending: false }).limit(15),
    supabase.from("incidents").select("id, severity, category, status, ai_summary, created_at").eq("domain_id", id).neq("status", "resolved").order("created_at", { ascending: false }),
  ]);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={domain.hostname}
        subtitle={
          <>
            Health <span className={`font-mono font-semibold ${scoreTone(domain.last_health_score)}`}>{domain.last_health_score ?? "—"}</span>
            {" · "}last verified {timeAgo(domain.last_verified_at)}
            {domain.is_paused_by_plan && " · paused by plan limit"}
          </>
        }
        actions={
          <a href={`/?url=${encodeURIComponent(`https://${domain.hostname}`)}`} className={secondaryButton}>
            Run a 3-state audit now
          </a>
        }
      />

      {(incidents ?? []).length > 0 && (
        <Card title="Open incidents">
          <ul className="divide-y divide-border-hairline">
            {(incidents ?? []).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Badge value={i.severity} />
                <a href={`/dashboard/incidents/${i.id}`} className="font-medium text-ink-primary hover:underline">
                  {CATEGORY_LABELS[i.category] ?? i.category}
                </a>
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink-secondary">{i.ai_summary}</span>
                {i.status === "muted" && <Badge value="muted" />}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Journeys">
        <div className="mb-4 flex justify-end">
          <a href={`/dashboard/domains/${domain.id}/journeys/new`} className={primaryButton}>New journey</a>
        </div>
        {(journeys ?? []).length === 0 ? (
          <EmptyState
            title="No journeys yet"
            body="Journeys replay your Add to Cart and Checkout flow on a schedule and check that every pixel fires with the right parameters."
          />
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
              <tr><th className="pb-2">Name</th><th className="pb-2">Schedule</th><th className="pb-2">Next run</th><th className="pb-2 text-right">Monitoring</th></tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {(journeys ?? []).map((j) => (
                <tr key={j.id}>
                  <td className="py-2.5 font-medium">{j.name}<div className="truncate text-[12px] font-normal text-ink-tertiary">{j.start_url}</div></td>
                  <td className="py-2.5 text-ink-secondary">{j.schedule_preset.replace("_", " ")}</td>
                  <td className="py-2.5 text-ink-secondary">{j.is_active ? timeAgo(j.next_run_at) : "—"}</td>
                  <td className="py-2.5 text-right">
                    <form action={setJourneyActive}>
                      <input type="hidden" name="journey_id" value={j.id} />
                      <input type="hidden" name="active" value={String(!j.is_active)} />
                      <button className={secondaryButton}>{j.is_active ? "Pause" : "Resume"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Recent runs">
        {(runs ?? []).length === 0 ? (
          <p className="text-[13px] text-ink-secondary">No runs yet.</p>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
              <tr><th className="pb-2">When</th><th className="pb-2">Type</th><th className="pb-2">Status</th><th className="pb-2">Score</th><th className="pb-2">Duration</th></tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {(runs ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="py-2 text-ink-secondary">{timeAgo(r.created_at)}</td>
                  <td className="py-2">{r.run_type.replace(/_/g, " ")}</td>
                  <td className="py-2"><Badge value={r.status} /></td>
                  <td className={`py-2 font-mono ${scoreTone(r.health_score)}`}>{r.health_score ?? "—"}</td>
                  <td className="py-2 text-ink-secondary">{r.duration_ms ? `${(r.duration_ms / 1000).toFixed(1)}s` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Deploy webhook">
          {plan.deployWebhooks ? (
            <DeployTokenForm domainId={domain.id} hasToken={Boolean(domain.webhook_token_hash)} appUrl={appUrl} />
          ) : (
            <p className="text-[13px] text-ink-secondary">Re-verify tracking after every deploy. Available on <a className="font-medium underline" href="/dashboard/billing">Agency and Scale</a>.</p>
          )}
        </Card>
        <Card title="Client status page">
          {plan.statusPages ? (
            <StatusPageForm
              domainId={domain.id}
              enabled={domain.public_status_enabled}
              slug={domain.public_status_slug}
              hasPasscode={Boolean(domain.status_passcode_hash)}
              defaultSlug={domain.hostname.replace(/^www\./, "").split(".")[0] ?? "client"}
            />
          ) : (
            <p className="text-[13px] text-ink-secondary">Share a branded, read-only health page with clients. Available on <a className="font-medium underline" href="/dashboard/billing">Agency and Scale</a>.</p>
          )}
        </Card>
      </div>

      <form action={deleteDomain} className="pt-2">
        <input type="hidden" name="domain_id" value={domain.id} />
        <button className="text-[13px] font-medium text-status-critical hover:underline">Remove {domain.hostname} and its history</button>
      </form>
    </div>
  );
}
