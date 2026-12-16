import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/dashboard/forms";
import { Hero } from "@/components/dashboard/ui";
import { SiteNav } from "@/components/site/SiteNav";
import { requireUser } from "@/lib/workspace";

export const metadata = { title: "Create your workspace — SignalGuard", robots: { index: false } };

export default async function OnboardingPage() {
  const { supabase } = await requireUser();
  const { count } = await supabase.from("workspaces").select("id", { count: "exact", head: true });
  if ((count ?? 0) > 0) redirect("/dashboard");

  return (
    <div className="min-h-screen pb-12">
      <SiteNav />
      <main className="mx-auto mt-8 max-w-[980px] px-3 sm:px-6">
        <div className="rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3">
          <div className="grid gap-3 rounded-[28px] bg-well p-3 md:grid-cols-2">
            <Hero className="flex min-h-[320px] flex-col justify-end" shapesClassName="-top-6 -right-10 h-[220px] w-[280px] sm:block">
              <p className="inline-flex w-fit rounded-full bg-white/15 px-3 py-1 text-[13px]">Step 1 of 2</p>
              <h1 className="mt-3 text-[34px] leading-[1.1] font-semibold tracking-[-0.02em]">Create your workspace</h1>
              <p className="mt-3 max-w-sm text-[15px] text-white/85">
                A workspace holds your monitored domains, alerts and client status pages. Agencies usually create one for the agency.
              </p>
            </Hero>
            <div className="flex flex-col justify-center p-2 sm:p-4">
              <div className="rounded-[22px] bg-surface p-6">
                <OnboardingForm />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
