import { notFound } from "next/navigation";
import { AuditReportView } from "@/components/audit/AuditReportView";
import { AUDIT_RUN_COLUMNS, hostnameOf, toAuditPayload, type AuditRunRow } from "@/lib/audit-report";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata = { title: "Audit report — SignalGuard" };

export default async function DashboardAuditReportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // RLS limits this to runs in the user's workspaces.
  const { supabase } = await getWorkspaceContext();
  const { data: run } = await supabase.from("audit_runs").select(AUDIT_RUN_COLUMNS).eq("public_slug", slug).maybeSingle();
  if (!run) notFound();

  const row = run as unknown as AuditRunRow;
  const finished = row.consent_results != null && row.status !== "queued" && row.status !== "running";

  return (
    <div className="space-y-3">
      <nav className="flex items-center gap-2 px-1 text-[14px] text-ink-tertiary">
        <a href="/dashboard/audit" className="hover:text-forest">Audit</a>
        <span>/</span>
        <span className="font-medium text-ink-primary">{hostnameOf(row.target_url)}</span>
      </nav>
      {finished ? (
        <AuditReportView audit={toAuditPayload(row)} inApp />
      ) : (
        <div className="rounded-[28px] bg-[#f8f8f6] px-6 py-16 text-center">
          <p className="text-[18px] font-semibold">This audit is still running or didn't finish.</p>
          <a href={`/dashboard/audit?url=${encodeURIComponent(row.target_url)}`} className="mt-4 inline-flex rounded-full bg-forest px-5 py-2.5 text-[14px] font-medium text-white">
            Run it again
          </a>
        </div>
      )}
    </div>
  );
}
