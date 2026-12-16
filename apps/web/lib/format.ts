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

export const VENDOR_LABELS: Record<string, string> = {
  ga4: "GA4",
  google_ads: "Google Ads",
  meta_pixel: "Meta Pixel",
  tiktok_pixel: "TikTok Pixel",
};

export const SCHEDULE_LABELS: Record<string, string> = {
  daily_06: "Daily",
  every_12h: "Every 12 hours",
  every_6h: "Every 6 hours",
};

export const REGION_LABELS: Record<string, string> = { eu: "EU", us: "US", uk: "UK" };

export const RUN_TYPE_LABELS: Record<string, string> = {
  scheduled_journey: "Scheduled",
  confirmation_retry: "Confirmation re-run",
  webhook_deploy: "After deploy",
  manual: "Run now",
  calibration: "Calibration",
  free_audit: "Free audit",
};

/** Plain-English headline for a run's outcome. */
export function runHeadline(status: string, awaitingConfirmation = false, failedChecks = 0): string {
  if (awaitingConfirmation) return "Failed once, re-running to confirm";
  switch (status) {
    case "queued":
      return "Waiting for a browser";
    case "running":
      return "Running now";
    case "passed":
      return "Every check passed";
    case "warning":
      return failedChecks === 1 ? "1 check needs attention" : `${failedChecks} checks need attention`;
    case "failed":
      return failedChecks === 1 ? "1 check failed" : `${failedChecks} checks failed`;
    case "waf_blocked":
      return "Blocked by the site's bot protection";
    case "blocked_oos":
      return "Stopped: product out of stock";
    case "transient_recovered":
      return "Recovered on the re-run";
    case "error":
      return "The run couldn't finish";
    default:
      return status.replace(/_/g, " ");
  }
}

export interface CheckLike {
  step_order: number;
  consent_state: string;
  vendor: string;
  tag_id: string;
  event_name: string;
  required_params: { key: string }[];
  max_fires: number;
  forbidden: boolean;
}

/** One-line description of a locked check, e.g. "Step 2 must fire Meta Pixel AddToCart with value, currency". */
export function describeCheck(a: CheckLike): string {
  const what = `${VENDOR_LABELS[a.vendor] ?? a.vendor} ${a.event_name === "*" ? "(any event)" : a.event_name}`;
  if (a.forbidden) {
    const when = a.consent_state === "reject_all" ? "after Reject All" : "before consent";
    return `${what} must NOT fire ${when}`;
  }
  const where = a.step_order === 0 ? "The landing page" : `Step ${a.step_order}`;
  const params = a.required_params.length > 0 ? ` with ${a.required_params.map((p) => p.key).join(", ")}` : "";
  const cap = a.max_fires > 0 ? ` (at most ${a.max_fires}×)` : "";
  return `${where} must fire ${what}${params}${cap}`;
}
