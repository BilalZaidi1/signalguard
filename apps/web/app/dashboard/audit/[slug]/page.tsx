import { notFound, redirect } from "next/navigation";
import { AuditReportView } from "@/components/audit/AuditReportView";
import { whiteButton } from "@/components/dashboard/ui";
import { claimFreeAudit } from "@/app/dashboard/audit-actions";
import { AUDIT_RUN_COLUMNS, hostnameOf, toAuditPayload, type AuditRunRow } from "@/lib/audit-report";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Audit report — SignalGuard" };

const KEPT_FOR: Record<string, string> = {
  free: "On the Free plan, saved reports are still deleted 7 days after the scan; paid plans keep them 90 or 180 days.",
  site: "Your plan keeps it for 90 days after the scan.",
  agency: "Your plan keeps it for 180 days after the scan.",
  scale: "Your plan keeps it for 180 days after the scan.",
};

function Breadcrumb({ host }: { host: string }) {
  return (
    <nav className="flex items-center gap-2 px-1 text-[14px] text-ink-tertiary">
      <a href="/dashboard/audit" className="hover:text-forest">Audit</a>
      <span>/</span>
      <span className="font-medium text-ink-primary">{host}</span>
    </nav>
  );
}

function isFinished(row: AuditRunRow) {
  return row.consent_results != null && row.status !== "queued" && row.status !== "running";
}

export default async function DashboardAuditReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ saved?: string; claim?: string }>;
}) {
  const { slug } = await params;
  const { saved, claim } = await searchParams;
  // RLS limits this to runs in the user's workspaces.
  const ctx = await getWorkspaceContext();
  const { data: run } = await ctx.supabase.from("audit_runs").select(AUDIT_RUN_COLUMNS).eq("public_slug", slug).maybeSingle();

  if (!run) {
    // Not in any of the user's workspaces: a free report from the public scanner can be saved here.
    const { data: free } = await getSupabaseServiceClient()
      .from("audit_runs")
      .select(`${AUDIT_RUN_COLUMNS}, run_type`)
      .eq("public_slug", slug)
      .maybeSingle();
    if (!free) notFound();
    const freeRow = free as unknown as AuditRunRow & { run_type: string };
    if (freeRow.workspace_id || freeRow.run_type !== "free_audit") redirect(`/audit/${slug}`);
    const expired = claim === "expired" || Boolean(freeRow.expires_at && new Date(freeRow.expires_at).getTime() < Date.now());
    const canSave = ctx.can("journeys.run");

    return (
      <div className="space-y-3">
        <Breadcrumb host={hostnameOf(freeRow.target_url)} />
        {expired ? (
          <div className="rounded-[28px] bg-[#f8f8f6] px-6 py-16 text-center">
            <p className="text-[18px] font-semibold">This free report has expired</p>
            <p className="mt-2 text-[14px] text-ink-secondary">Free reports are deleted 7 days after the scan. Run a fresh audit to save a new one.</p>
            <a href={`/dashboard/audit?url=${encodeURIComponent(freeRow.target_url)}`} className="mt-4 inline-flex rounded-full bg-forest px-5 py-2.5 text-[14px] font-medium text-white">
              Run a fresh audit
            </a>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] bg-forest px-6 py-5 text-white">
              <div className="max-w-2xl">
                <p className="text-[16px] font-semibold">This free report isn&apos;t in your workspace yet</p>
                <p className="mt-1 text-[13px] leading-relaxed text-white/85">
                  Free reports are deleted 7 days after the scan. Save it to {ctx.workspace.name} to keep it with your other audits.{" "}
                  {KEPT_FOR[ctx.workspace.plan_tier] ?? ""}
                </p>
              </div>
              {canSave ? (
                <form action={claimFreeAudit}>
                  <input type="hidden" name="slug" value={slug} />
                  <button type="submit" className={whiteButton}>
                    Save to {ctx.workspace.name}
                  </button>
                </form>
              ) : (
                <p className="max-w-xs text-[13px] text-white/90">Your role ({ctx.roleName}) can&apos;t save reports. Ask someone who can run audits.</p>
              )}
            </div>
            {isFinished(freeRow) ? (
              <AuditReportView audit={toAuditPayload(freeRow)} inApp />
            ) : (
              <div className="rounded-[28px] bg-[#f8f8f6] px-6 py-16 text-center">
                <p className="text-[18px] font-semibold">This audit is still running or didn&apos;t finish.</p>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  const row = run as unknown as AuditRunRow;

  return (
    <div className="space-y-3">
      <Breadcrumb host={hostnameOf(row.target_url)} />
      {saved === "1" && (
        <p className="rounded-full bg-status-healthy-bg px-4 py-2.5 text-[14px] font-medium text-status-healthy">
          Saved to {ctx.workspace.name}. You&apos;ll find it under Audit.
        </p>
      )}
      {isFinished(row) ? (
        <AuditReportView audit={toAuditPayload(row)} inApp />
      ) : (
        <div className="rounded-[28px] bg-[#f8f8f6] px-6 py-16 text-center">
          <p className="text-[18px] font-semibold">This audit is still running or didn&apos;t finish.</p>
          <a href={`/dashboard/audit?url=${encodeURIComponent(row.target_url)}`} className="mt-4 inline-flex rounded-full bg-forest px-5 py-2.5 text-[14px] font-medium text-white">
            Run it again
          </a>
        </div>
      )}
    </div>
  );
}
