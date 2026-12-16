import { notFound } from "next/navigation";
import { PLAN_LIMITS } from "@signalguard/core";
import { JourneyBuilder } from "@/components/dashboard/JourneyBuilder";
import { EmptyState, PageHeader, primaryButton } from "@/components/dashboard/ui";
import { getWorkspaceContext } from "@/lib/workspace";

export default async function NewJourneyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, workspace } = await getWorkspaceContext();
  const { data: domain } = await supabase.from("domains").select("id, hostname").eq("id", id).eq("workspace_id", workspace.id).maybeSingle();
  if (!domain) notFound();

  const plan = PLAN_LIMITS[workspace.plan_tier];
  const { count } = await supabase.from("journeys").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).eq("is_active", true);
  const atLimit = (count ?? 0) >= plan.activeJourneys;

  return (
    <div className="max-w-7xl">
      <PageHeader
        title="New journey"
        subtitle={<><a href={`/dashboard/domains/${domain.id}`} className="hover:underline">{domain.hostname}</a> · {count ?? 0} of {plan.activeJourneys} active journeys used</>}
      />
      {atLimit ? (
        <EmptyState
          title="Active journey limit reached"
          body={`The ${plan.label} plan includes ${plan.activeJourneys} active journeys. Pause one or upgrade to add more.`}
          action={<a href="/dashboard/billing" className={primaryButton}>See plans</a>}
        />
      ) : (
        <JourneyBuilder domainId={domain.id} hostname={domain.hostname} />
      )}
    </div>
  );
}
