import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/dashboard/forms";
import { SiteNav } from "@/components/site/SiteNav";
import { requireUser } from "@/lib/workspace";

export const metadata = { title: "Create your workspace — SignalGuard", robots: { index: false } };

export default async function OnboardingPage() {
  const { supabase } = await requireUser();
  const { count } = await supabase.from("workspaces").select("id", { count: "exact", head: true });
  if ((count ?? 0) > 0) redirect("/dashboard");

  return (
    <div className="min-h-screen bg-canvas">
      <SiteNav />
      <main className="mx-auto max-w-[440px] px-4 pt-20 pb-24">
        <p className="text-[11px] font-semibold tracking-[0.06em] text-ink-tertiary uppercase">Step 1 of 2</p>
        <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.02em] text-ink-primary">Create your workspace</h1>
        <p className="mt-2 mb-8 text-[14px] text-ink-secondary">
          A workspace holds your monitored domains, alerts and client status pages. Agencies usually create one for the agency.
        </p>
        <div className="rounded-[8px] border border-border-hairline bg-surface p-6">
          <OnboardingForm />
        </div>
      </main>
    </div>
  );
}
