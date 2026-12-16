import { notFound, redirect } from "next/navigation";
import { PLAN_LIMITS } from "@signalguard/core";
import { JourneyBuilder } from "@/components/dashboard/JourneyBuilder";
import { EmptyState, Hero, Sheet, primaryButton } from "@/components/dashboard/ui";
import { ChevronRight } from "lucide-react";
import { getWorkspaceContext } from "@/lib/workspace";

export default async function NewJourneyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getWorkspaceContext();
  const { supabase, workspace } = ctx;
  if (!ctx.can("journeys.manage")) redirect(`/dashboard/domains/${id}?denied=journeys.manage`);
  const { data: domain } = await supabase.from("domains").select("id, hostname").eq("id", id).eq("workspace_id", workspace.id).maybeSingle();
  if (!domain) notFound();

  const plan = PLAN_LIMITS[workspace.plan_tier];
  const { count } = await supabase.from("journeys").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).eq("is_active", true);
  const atLimit = (count ?? 0) >= plan.activeJourneys;

  return (
    <Sheet className="space-y-4">
      <Hero>
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[14px] text-white/85">
          <a href="/dashboard" className="hover:text-white">Fleet</a>
          <ChevronRight className="h-4 w-4" />
          <a href={`/dashboard/domains/${domain.id}`} className="truncate hover:text-white">{domain.hostname}</a>
          <ChevronRight className="h-4 w-4" />
          <span>New journey</span>
        </nav>
        <h1 className="mt-2 text-[34px] leading-tight font-semibold tracking-[-0.02em] sm:text-[44px]">New journey</h1>
        <p className="mt-2 max-w-xl text-[15px] text-white/85">
          Scan the store to plan the steps (or write them yourself), run a calibration, then lock in which tracking events must fire.
        </p>
        <p className="mt-4 inline-flex rounded-full bg-white/15 px-3 py-1 text-[13px]">{count ?? 0} of {plan.activeJourneys} active journeys used</p>
      </Hero>
      {atLimit ? (
        <EmptyState
          title="Active journey limit reached"
          body={`The ${plan.label} plan includes ${plan.activeJourneys} active journeys. Pause one or upgrade to add more.`}
          action={<a href="/dashboard/billing" className={primaryButton}>See plans</a>}
        />
      ) : (
        <JourneyBuilder domainId={domain.id} hostname={domain.hostname} />
      )}
    </Sheet>
  );
}
