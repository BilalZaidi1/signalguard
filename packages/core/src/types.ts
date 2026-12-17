export type VendorType = "ga4" | "google_ads" | "meta_pixel" | "tiktok_pixel";

export type ConsentPhase = "pre_consent" | "reject_all" | "accept_all";

export type AuditStatus =
  | "queued"
  | "running"
  | "passed"
  | "warning"
  | "failed"
  | "waf_blocked"
  | "blocked_oos"
  | "transient_recovered"
  | "error";

export type GcdSignalState =
  | "unset"
  | "denied_default"
  | "denied_default_and_update"
  | "denied_to_granted"
  | "denied_update_only"
  | "granted_default"
  | "granted_update_only"
  | "granted_to_denied"
  | "granted_default_and_update"
  | "unknown";

export interface DecodedConsentModeV2 {
  gcs: string | null;
  gcs_decoded: {
    ad_storage: "granted" | "denied" | "unknown";
    analytics_storage: "granted" | "denied" | "unknown";
  } | null;
  gcd: string | null;
  gcd_decoded: {
    ad_storage: GcdSignalState;
    analytics_storage: GcdSignalState;
    ad_user_data: GcdSignalState;
    ad_personalization: GcdSignalState;
  } | null;
}

export interface TelemetryEvent {
  vendor: VendorType;
  endpoint_type: "standard" | "first_party_sgtm";
  tag_id: string;
  event_name: string;
  event_id: string | null;
  value: number | null;
  currency: string | null;
  transaction_id: string | null;
  consent_mode_v2: DecodedConsentModeV2 | null;
  request_url_sanitized: string;
  params: Record<string, string | number | boolean | null>;
  timestamp_ms: number;
}

export interface CookieMetadata {
  name: string;
  domain: string;
  path: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
}

export interface PhaseResult {
  phase: ConsentPhase;
  state: "completed" | "no_cmp_detected" | "cmp_interaction_failed" | "waf_blocked";
  cookies_set: CookieMetadata[];
  events: TelemetryEvent[];
  data_layer_events: Array<Record<string, unknown>>;
  consent_mode_summary: DecodedConsentModeV2 | null;
  elapsed_ms: number;
}

export type FindingCode =
  | "CRITICAL_PRE_CONSENT_LEAK"
  | "CRITICAL_REJECT_LEAK"
  | "CONSENT_MODE_V2_MISCONFIG"
  | "DUPLICATE_BASE_TAG"
  | "MISSING_META_EVENT_ID"
  | "NO_CMP_DETECTED_WITH_AD_TAGS";

export interface AuditFinding {
  code: FindingCode;
  severity: "critical" | "warning";
  vendor: VendorType | "cmp";
  tag_id: string | null;
  deduction: number;
  summary: string;
  evidence?: Record<string, unknown>;
}

export interface ThreeStateAuditReport {
  target_url: string;
  hostname: string;
  proxy_region: "eu" | "us" | "uk";
  status: AuditStatus;
  health_score: number;
  cmp_detected: string | null;
  waf_signature: string | null;
  duration_ms: number;
  created_at: string;
  consent_results: {
    pre_consent: PhaseResult;
    reject_all: PhaseResult;
    accept_all: PhaseResult;
  };
  findings: AuditFinding[];
}
