import { Badge, EmptyState, PageHeader } from "@/components/dashboard/ui";
import { CATEGORY_LABELS, timeAgo } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";

const FILTERS = ["open", "muted", "resolved"] as const;

export default async function IncidentsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: raw } = await searchParams;
  const status = FILTERS.includes(raw as (typeof FILTERS)[number]) ? raw! : "open";
  const { supabase, workspace } = await getWorkspaceContext();
  const { data } = await supabase
    .from("incidents")
    .select("id, severity, category, status, ai_summary, created_at, domains(hostname), journeys(name)")
    .eq("workspace_id", workspace.id)
    .eq("status", status)
    .order("created_at", { ascending: false })
    .limit(100);
  const incidents = (data ?? []) as unknown as {
    id: string; severity: string; category: string; status: string; ai_summary: string; created_at: string;
    domains: { hostname: string } | null; journeys: { name: string } | null;
  }[];

  return (
    <div className="max-w-5xl">
      <PageHeader title="Incidents" subtitle="Failures confirmed by a second clean-session run, with AI fix tickets." />
      <div className="mb-4 flex gap-1">
        {FILTERS.map((f) => (
          <a key={f} href={`/dashboard/incidents?status=${f}`} className={`rounded-[6px] px-3 py-1.5 text-[13px] font-medium capitalize ${f === status ? "bg-ink-primary text-canvas" : "text-ink-secondary hover:bg-subtle"}`}>
            {f}
          </a>
        ))}
      </div>
      {incidents.length === 0 ? (
        <EmptyState title={`No ${status} incidents`} body={status === "open" ? "All monitored funnels are passing." : "Nothing here yet."} />
      ) : (
        <ul className="divide-y divide-border-hairline rounded-[8px] border border-border-hairline bg-surface">
          {incidents.map((i) => (
            <li key={i.id}>
              <a href={`/dashboard/incidents/${i.id}`} className="flex flex-wrap items-center gap-3 px-5 py-4 hover:bg-subtle">
                <Badge value={i.severity} />
                <span className="font-medium text-ink-primary">{CATEGORY_LABELS[i.category] ?? i.category}</span>
                <span className="text-[13px] text-ink-secondary">{i.domains?.hostname} · {i.journeys?.name}</span>
                <span className="ml-auto text-[12px] text-ink-tertiary">{timeAgo(i.created_at)}</span>
                <p className="w-full truncate text-[13px] text-ink-secondary">{i.ai_summary}</p>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
