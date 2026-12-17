import { inferStoreRegion, type AuditFinding } from "@signalguard/core";
import type { PublicAuditPayload } from "@/components/audit/AuditReportView";

export interface AuditRunRow {
  id: string;
  public_slug: string;
  target_url: string;
  proxy_region: string;
  status: string;
  health_score: number | null;
  cmp_detected: string | null;
  consent_results: unknown;
  findings_json: unknown;
  duration_ms: number | null;
  expires_at: string | null;
  created_at: string;
  workspace_id?: string | null;
}

export const AUDIT_RUN_COLUMNS =
  "id, public_slug, target_url, proxy_region, status, health_score, cmp_detected, consent_results, findings_json, duration_ms, expires_at, created_at, workspace_id";

export function hostnameOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Every currency the captured tracking events mention, across the three consent states. */
export function currenciesIn(consentResults: unknown): string[] {
  if (!consentResults || typeof consentResults !== "object") return [];
  return Object.values(consentResults as Record<string, { events?: Array<{ currency?: string | null }> } | null>).flatMap((phase) =>
    (phase?.events ?? []).map((e) => e.currency ?? "").filter(Boolean)
  );
}

/** Shapes a stored audit run into the report view's payload. */
export function toAuditPayload(run: AuditRunRow): PublicAuditPayload {
  const findings = (run.findings_json ?? []) as AuditFinding[];
  const firstFinding = findings[0];
  return {
    audit_id: run.id,
    public_slug: run.public_slug,
    target_url: run.target_url,
    hostname: hostnameOf(run.target_url),
    proxy_region: run.proxy_region,
    status: run.status,
    health_score: run.health_score ?? 0,
    cmp_detected: run.cmp_detected,
    duration_ms: run.duration_ms ?? 0,
    created_at: run.created_at,
    expires_at: run.expires_at,
    consent_results: run.consent_results as PublicAuditPayload["consent_results"],
    findings,
    store_region: inferStoreRegion({ hostname: hostnameOf(run.target_url), currencies: currenciesIn(run.consent_results) }),
    ai_fix_preview: firstFinding
      ? {
          unlocked_issue_index: 0,
          locked_remaining_count: Math.max(0, findings.length - 1),
          executive_impact: firstFinding.summary,
          remediation_steps: [
            `Inspect ${firstFinding.vendor.toUpperCase()} (${firstFinding.tag_id ?? "tag"}) inside Google Tag Manager Consent Overview.`,
            "Ensure ad_storage and analytics_storage default to 'denied' prior to user CMP interaction.",
          ],
          code_or_gtm_snippet:
            "gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });",
        }
      : null,
  };
}
