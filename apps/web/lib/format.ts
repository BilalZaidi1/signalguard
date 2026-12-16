export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 0) return `in ${formatSpan(-s)}`;
  if (s < 45) return "just now";
  return `${formatSpan(s)} ago`;
}

function formatSpan(s: number): string {
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

export function scoreTone(score: number | null | undefined): string {
  if (score == null) return "text-ink-tertiary";
  if (score >= 90) return "text-status-healthy";
  if (score >= 60) return "text-status-warning";
  return "text-status-critical";
}

export const CATEGORY_LABELS: Record<string, string> = {
  pre_consent_leak: "Pre-consent leak",
  reject_leak: "Fires after Reject All",
  missing_event: "Missing event",
  param_drop: "Dropped parameter",
  duplicate_fire: "Duplicate firing",
  consent_mode_error: "Consent Mode error",
};
