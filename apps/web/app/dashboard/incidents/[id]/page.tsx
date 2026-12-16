import { notFound } from "next/navigation";
import { diffLines } from "@signalguard/core";
import { updateIncidentStatus } from "@/app/dashboard/actions";
import { CopyButton } from "@/components/dashboard/forms";
import { Badge, Card, PageHeader, secondaryButton, Sheet } from "@/components/dashboard/ui";
import { CATEGORY_LABELS, timeAgo } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/workspace";

function payloadView(run: { consent_results: unknown; findings_json: unknown } | null): string {
  if (!run) return "";
  return JSON.stringify({ findings: run.findings_json, consent_results: run.consent_results }, null, 2);
}

export default async function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getWorkspaceContext();
  const { supabase, workspace } = ctx;
  const canManageIncidents = ctx.can("incidents.manage");
  const { data: incident } = await supabase
    .from("incidents")
    .select("*, domains(hostname), journeys(name)")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!incident) notFound();

  const runIds = [incident.latest_run_id, incident.last_good_run_id].filter(Boolean) as string[];
  const { data: runs } = await supabase.from("audit_runs").select("id, consent_results, findings_json, created_at").in("id", runIds);
  const latest = runs?.find((r) => r.id === incident.latest_run_id) ?? null;
  const lastGood = runs?.find((r) => r.id === incident.last_good_run_id) ?? null;
  const diff = lastGood && latest ? diffLines(payloadView(lastGood), payloadView(latest)) : [];
  const steps = (incident.ai_remediation_steps ?? []) as string[];

  return (
    <div>
      <PageHeader
        title={CATEGORY_LABELS[incident.category] ?? incident.category}
        subtitle={
          <>
            <a className="hover:underline" href={`/dashboard/domains/${incident.domain_id}`}>{incident.domains?.hostname}</a>
            {" · "}
            <a className="hover:underline" href={`/dashboard/domains/${incident.domain_id}/journeys/${incident.journey_id}`}>{incident.journeys?.name}</a>
            {" · "}opened {timeAgo(incident.created_at)}
            {" · "}
            <a className="font-medium text-forest hover:underline" href={`/dashboard/runs/${incident.latest_run_id}`}>View failing run</a>
          </>
        }
        actions={
          <div className="flex items-center gap-2">
            <Badge value={incident.severity} />
            <Badge value={incident.status} />
            {canManageIncidents && (incident.status === "open" ? (["resolve", "mute"] as const) : incident.status === "muted" ? (["resolve", "reopen"] as const) : (["reopen"] as const))
              .map((a) => (
                <form key={a} action={updateIncidentStatus}>
                  <input type="hidden" name="incident_id" value={incident.id} />
                  <input type="hidden" name="action" value={a} />
                  <button className={secondaryButton}>{a === "mute" ? "Mute 7 days" : a[0]!.toUpperCase() + a.slice(1)}</button>
                </form>
              ))}
          </div>
        }
      />

      <Sheet className="space-y-3">
      <Card title="What happened">
        <p className="text-[14px] leading-relaxed text-ink-primary">{incident.ai_summary}</p>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-secondary"><span className="font-semibold text-ink-primary">Root cause: </span>{incident.ai_root_cause}</p>
        {incident.ai_fallback_used && <p className="mt-3 text-[12px] text-ink-tertiary">AI triage was unavailable; this ticket uses a deterministic template.</p>}
      </Card>

      <Card title="Fix ticket">
        {steps.length > 0 && (
          <ol className="mb-4 list-decimal space-y-1.5 pl-5 text-[13px] text-ink-primary">
            {steps.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        )}
        {incident.ai_code_snippet && (
          <pre className="mb-4 overflow-x-auto rounded-[14px] bg-subtle p-3 font-mono text-[12px]">{incident.ai_code_snippet}</pre>
        )}
        <CopyButton value={incident.ai_fix_markdown} label="Copy developer ticket (Markdown)" />
      </Card>

      <Card
        title="Payload diff: last good run → failing run"
        action={
          lastGood ? (
            <a className="text-[13px] font-medium text-forest hover:underline" href={`/dashboard/runs/${lastGood.id}`}>Last good run</a>
          ) : undefined
        }
      >
        {diff.length === 0 ? (
          <p className="text-[13px] text-ink-secondary">No baseline run is stored for comparison yet.</p>
        ) : (
          <pre className="max-h-[520px] overflow-auto rounded-[14px] border border-border-hairline font-mono text-[12px] leading-5">
            {diff.map((l, i) => (
              <div
                key={i}
                className={l.kind === "added" ? "bg-status-healthy-bg text-status-healthy" : l.kind === "removed" ? "bg-status-critical-bg text-status-critical" : "text-ink-secondary"}
              >
                <span className="inline-block w-5 select-none pl-1">{l.kind === "added" ? "+" : l.kind === "removed" ? "−" : " "}</span>
                {l.text}
              </div>
            ))}
          </pre>
        )}
      </Card>
      </Sheet>
    </div>
  );
}
