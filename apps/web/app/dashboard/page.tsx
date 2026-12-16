import { PLAN_LIMITS } from "@signalguard/core";
import { AddDomainForm } from "@/components/dashboard/forms";
import { Badge, EmptyState, PageHeader, primaryButton } from "@/components/dashboard/ui";
import { scoreTone, timeAgo } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";

interface DomainRow {
  id: string;
  hostname: string;
  last_health_score: number | null;
  last_verified_at: string | null;
  is_paused_by_plan: boolean;
  journeys: { count: number }[];
}

export default async function FleetPage() {
  const { supabase, workspace } = await getWorkspaceContext();
  const plan = PLAN_LIMITS[workspace.plan_tier];

  const [{ data: domainData }, { data: incidentData }] = await Promise.all([
    supabase
      .from("domains")
      .select("id, hostname, last_health_score, last_verified_at, is_paused_by_plan, journeys(count)")
      .eq("workspace_id", workspace.id)
      .order("hostname"),
    supabase.from("incidents").select("domain_id, severity").eq("workspace_id", workspace.id).eq("status", "open"),
  ]);
  const domains = (domainData ?? []) as DomainRow[];
  const openByDomain = new Map<string, { critical: number; warning: number }>();
  for (const i of (incidentData ?? []) as { domain_id: string; severity: "critical" | "warning" }[]) {
    const c = openByDomain.get(i.domain_id) ?? { critical: 0, warning: 0 };
    c[i.severity]++;
    openByDomain.set(i.domain_id, c);
  }
  const activeCount = domains.filter((d) => !d.is_paused_by_plan).length;
  const atLimit = activeCount >= plan.domains;

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Fleet overview"
        subtitle={`${activeCount} of ${plan.domains} monitored domain${plan.domains === 1 ? "" : "s"} on the ${plan.label} plan`}
      />

      {plan.domains === 0 ? (
        <EmptyState
          title="Start monitoring your first funnel"
          body="Daily journey monitoring, Slack alerts and the Monday digest start on the Site plan ($39/month). Free audits stay unlimited on the homepage."
          action={<a href="/dashboard/billing" className={primaryButton}>Choose a plan</a>}
        />
      ) : (
        <>
          <div className="mb-6">
            <AddDomainForm disabled={atLimit} />
            {atLimit && (
              <p className="mt-2 text-[13px] text-ink-secondary">
                Domain limit reached. <a href="/dashboard/billing" className="font-medium text-ink-primary underline">Upgrade</a> to add more.
              </p>
            )}
          </div>

          {domains.length === 0 ? (
            <EmptyState title="No domains yet" body="Add a client or store domain above, then set up its checkout journey." />
          ) : (
            <div className="overflow-x-auto rounded-[8px] border border-border-hairline bg-surface">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-border-hairline text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">
                  <tr>
                    <th className="px-4 py-3">Domain</th>
                    <th className="px-4 py-3">Health</th>
                    <th className="px-4 py-3">Open incidents</th>
                    <th className="px-4 py-3">Journeys</th>
                    <th className="px-4 py-3">Last verified</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {domains.map((d) => {
                    const open = openByDomain.get(d.id);
                    return (
                      <tr key={d.id} className="hover:bg-subtle">
                        <td className="px-4 py-3 font-medium">
                          <a href={`/dashboard/domains/${d.id}`} className="text-ink-primary hover:underline">{d.hostname}</a>
                          {d.is_paused_by_plan && <span className="ml-2"><Badge value="paused" /></span>}
                        </td>
                        <td className={`px-4 py-3 font-mono font-semibold ${scoreTone(d.last_health_score)}`}>
                          {d.last_health_score ?? "—"}
                        </td>
                        <td className="px-4 py-3">
                          {open ? (
                            <span className="flex gap-1.5">
                              {open.critical > 0 && <Badge value={`${open.critical} critical`} tone="critical" />}
                              {open.warning > 0 && <Badge value={`${open.warning} warning`} tone="warning" />}
                            </span>
                          ) : (
                            <span className="text-status-healthy">None</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">{d.journeys[0]?.count ?? 0}</td>
                        <td className="px-4 py-3 text-ink-secondary">{timeAgo(d.last_verified_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
