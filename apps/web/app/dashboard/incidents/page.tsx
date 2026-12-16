import { ArrowUpRight, Badge, EmptyState, PageHeader, Sheet } from "@/components/dashboard/ui";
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
    <div>
      <PageHeader title="Incidents" subtitle="Failures confirmed by a second clean-session run, each with an AI fix ticket." />
      <Sheet>
        <div className="mb-4 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <a
              key={f}
              href={`/dashboard/incidents?status=${f}`}
              className={`rounded-full px-5 py-2 text-[14px] font-medium capitalize transition-colors ${f === status ? "bg-mustard text-ink-primary" : "text-ink-secondary hover:bg-well"}`}
            >
              {f}
            </a>
          ))}
        </div>
        {incidents.length === 0 ? (
          <EmptyState title={`No ${status} incidents`} body={status === "open" ? "All monitored funnels are passing." : "Nothing here yet."} />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {incidents.map((i) => (
              <li key={i.id}>
                <a href={`/dashboard/incidents/${i.id}`} className="flex h-full flex-col rounded-[18px] bg-surface p-5 transition-transform hover:-translate-y-0.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[16px] font-semibold">{CATEGORY_LABELS[i.category] ?? i.category}</p>
                      <p className="mt-0.5 truncate text-[13px] text-ink-tertiary">{i.domains?.hostname} · {i.journeys?.name} · {timeAgo(i.created_at)}</p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-forest" />
                  </div>
                  <p className="mt-3 line-clamp-2 text-[14px] text-ink-secondary">{i.ai_summary}</p>
                  <div className="mt-4"><Badge value={i.severity} /></div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
