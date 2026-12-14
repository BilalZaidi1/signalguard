import type { AuditFinding, AuditStatus, PhaseResult, VendorType } from "../types.ts";
import { isConsentGrantedInState } from "../parsers/consent-mode.ts";

const AD_VENDORS: Set<VendorType> = new Set(["meta_pixel", "tiktok_pixel", "google_ads"]);
const META_CONVERSION_EVENTS = new Set([
  "ViewContent",
  "AddToCart",
  "InitiateCheckout",
  "Purchase",
  "Lead",
  "CompleteRegistration",
]);

export interface ScoreComputationResult {
  health_score: number;
  status: AuditStatus;
  findings: AuditFinding[];
}

export function computeAuditScoreAndFindings(
  preConsent: PhaseResult,
  rejectAll: PhaseResult,
  acceptAll: PhaseResult,
  cmpDetected: string | null
): ScoreComputationResult {
  const findings: AuditFinding[] = [];
  let totalDeduction = 0;

  // 1. CRITICAL_PRE_CONSENT_LEAK (-35 per offending vendor, cap -70)
  const preConsentLeakingVendors = new Map<VendorType, string>();
  for (const ev of preConsent.events) {
    if (AD_VENDORS.has(ev.vendor)) {
      preConsentLeakingVendors.set(ev.vendor, ev.tag_id);
    } else if (ev.vendor === "ga4" && isConsentGrantedInState(ev.consent_mode_v2)) {
      preConsentLeakingVendors.set("ga4", ev.tag_id);
    }
  }

  let preLeakDeducted = 0;
  for (const [vendor, tagId] of preConsentLeakingVendors.entries()) {
    const deduction = Math.min(35, 70 - preLeakDeducted);
    preLeakDeducted += deduction;
    totalDeduction += deduction;
    findings.push({
      code: "CRITICAL_PRE_CONSENT_LEAK",
      severity: "critical",
      vendor,
      tag_id: tagId,
      deduction: -deduction,
      summary: `${vendor.toUpperCase()} (${tagId}) transmitted tracking data prior to any user consent interaction.`,
    });
  }

  // 2. CRITICAL_REJECT_LEAK (-30 per offending vendor, cap -60)
  if (rejectAll.state === "completed") {
    const rejectLeakingVendors = new Map<VendorType, string>();
    for (const ev of rejectAll.events) {
      if (AD_VENDORS.has(ev.vendor)) {
        rejectLeakingVendors.set(ev.vendor, ev.tag_id);
      } else if (ev.vendor === "ga4" && isConsentGrantedInState(ev.consent_mode_v2)) {
        rejectLeakingVendors.set("ga4", ev.tag_id);
      }
    }

    let rejectLeakDeducted = 0;
    for (const [vendor, tagId] of rejectLeakingVendors.entries()) {
      const deduction = Math.min(30, 60 - rejectLeakDeducted);
      rejectLeakDeducted += deduction;
      totalDeduction += deduction;
      findings.push({
        code: "CRITICAL_REJECT_LEAK",
        severity: "critical",
        vendor,
        tag_id: tagId,
        deduction: -deduction,
        summary: `${vendor.toUpperCase()} (${tagId}) continued firing after clicking "Reject All" on ${cmpDetected ?? "CMP"}.`,
      });
    }
  }

  // 3. CONSENT_MODE_V2_MISCONFIG (-20, cap -20)
  const googleEventsAll = [...preConsent.events, ...acceptAll.events].filter(
    (e) => e.vendor === "ga4" || e.vendor === "google_ads"
  );
  if (cmpDetected && googleEventsAll.length > 0) {
    const acceptGoogleEvents = acceptAll.events.filter(
      (e) => e.vendor === "ga4" || e.vendor === "google_ads"
    );
    const anyAllUnset = googleEventsAll.some((e) => {
      const d = e.consent_mode_v2?.gcd_decoded;
      return (
        d &&
        d.ad_storage === "unset" &&
        d.analytics_storage === "unset" &&
        d.ad_user_data === "unset" &&
        d.ad_personalization === "unset"
      );
    });
    const acceptNeverGranted =
      acceptAll.state === "completed" &&
      acceptGoogleEvents.length > 0 &&
      !acceptGoogleEvents.some((e) => isConsentGrantedInState(e.consent_mode_v2));

    if (anyAllUnset || acceptNeverGranted) {
      totalDeduction += 20;
      findings.push({
        code: "CONSENT_MODE_V2_MISCONFIG",
        severity: "critical",
        vendor: "ga4",
        tag_id: googleEventsAll[0]?.tag_id ?? null,
        deduction: -20,
        summary: anyAllUnset
          ? "Google Consent Mode v2 signals (gcd) are unset across all four consent slots."
          : `Google tags failed to transition to granted consent after clicking "Accept All" on ${cmpDetected}.`,
      });
    }
  }

  // 4. DUPLICATE_BASE_TAG (-15 per duplicated tag, cap -30)
  const targetPhaseForDups = acceptAll.state === "completed" ? acceptAll : preConsent;
  const eventCounts = new Map<string, { vendor: VendorType; tagId: string; eventName: string; count: number }>();
  for (const ev of targetPhaseForDups.events) {
    const key = `${ev.vendor}::${ev.tag_id}::${ev.event_name}`;
    const existing = eventCounts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      eventCounts.set(key, { vendor: ev.vendor, tagId: ev.tag_id, eventName: ev.event_name, count: 1 });
    }
  }

  let dupDeducted = 0;
  for (const entry of eventCounts.values()) {
    if (entry.count > 1 && dupDeducted < 30) {
      const deduction = Math.min(15, 30 - dupDeducted);
      dupDeducted += deduction;
      totalDeduction += deduction;
      findings.push({
        code: "DUPLICATE_BASE_TAG",
        severity: "warning",
        vendor: entry.vendor,
        tag_id: entry.tagId,
        deduction: -deduction,
        summary: `${entry.vendor.toUpperCase()} (${entry.tagId}) fired "${entry.eventName}" ${entry.count} times on a single page load.`,
      });
    }
  }

  // 5. MISSING_META_EVENT_ID (-10, cap -10)
  const missingMetaEventId = [...preConsent.events, ...acceptAll.events].find(
    (e) => e.vendor === "meta_pixel" && META_CONVERSION_EVENTS.has(e.event_name) && !e.event_id
  );
  if (missingMetaEventId) {
    totalDeduction += 10;
    findings.push({
      code: "MISSING_META_EVENT_ID",
      severity: "warning",
      vendor: "meta_pixel",
      tag_id: missingMetaEventId.tag_id,
      deduction: -10,
      summary: `Meta Pixel (${missingMetaEventId.tag_id}) fired "${missingMetaEventId.event_name}" without an event_id (eid), breaking CAPI deduplication.`,
    });
  }

  // 6. NO_CMP_DETECTED_WITH_AD_TAGS (-10, cap -10)
  const hasAdTagsPreConsent = preConsent.events.some((e) => AD_VENDORS.has(e.vendor));
  if (!cmpDetected && hasAdTagsPreConsent) {
    totalDeduction += 10;
    findings.push({
      code: "NO_CMP_DETECTED_WITH_AD_TAGS",
      severity: "warning",
      vendor: "cmp",
      tag_id: null,
      deduction: -10,
      summary: "No Cookie Consent Management Platform (CMP) banner was detected while active ad pixels fired immediately on load.",
    });
  }

  const health_score = Math.max(0, 100 - totalDeduction);
  const status: AuditStatus =
    health_score >= 90 ? "passed" : health_score >= 60 ? "warning" : "failed";

  return { health_score, status, findings };
}
