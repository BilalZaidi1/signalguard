import type { TelemetryEvent, VendorType } from "../types.ts";
import { isConsentGrantedInState } from "../parsers/consent-mode.ts";

export type ParamValidationRule = "numeric_gt_zero" | "iso_4217" | "non_empty_string";

export interface RequiredParamAssertion {
  key: "value" | "currency" | "event_id" | "transaction_id" | string;
  rule: ParamValidationRule;
}

export interface BaselineAssertion {
  step_order: number;
  consent_state: "pre_consent" | "reject_all" | "accept_all";
  vendor: VendorType;
  tag_id: string;
  event_name: string;
  required_params: RequiredParamAssertion[];
  max_fires: number;
  forbidden: boolean;
}

export type IncidentCategory =
  | "pre_consent_leak"
  | "reject_leak"
  | "missing_event"
  | "param_drop"
  | "duplicate_fire"
  | "consent_mode_error";

export interface AssertionViolation {
  step_order: number;
  category: IncidentCategory;
  severity: "critical" | "warning";
  vendor: VendorType;
  tag_id: string;
  event_name: string;
  expected: Record<string, unknown>;
  observed: Record<string, unknown>;
  message: string;
}

const ISO_4217_REGEX = /^[A-Z]{3}$/;

function extractParamValue(ev: TelemetryEvent, key: string): unknown {
  if (key === "value") return ev.value;
  if (key === "currency") return ev.currency;
  if (key === "event_id") return ev.event_id;
  if (key === "transaction_id") return ev.transaction_id;
  return ev.params[key] ?? null;
}

function validateParam(val: unknown, rule: ParamValidationRule): boolean {
  if (val === null || val === undefined || val === "") return false;
  if (rule === "numeric_gt_zero") {
    const num = Number(val);
    return Number.isFinite(num) && num > 0;
  }
  if (rule === "iso_4217") {
    return typeof val === "string" && ISO_4217_REGEX.test(val.trim().toUpperCase());
  }
  return typeof val === "string" ? val.trim().length > 0 : String(val).length > 0;
}

export function evaluateBaselineAssertions(
  stepOrder: number,
  consentState: "pre_consent" | "reject_all" | "accept_all",
  events: TelemetryEvent[],
  assertions: BaselineAssertion[]
): AssertionViolation[] {
  const violations: AssertionViolation[] = [];
  const scoped = assertions.filter(
    (a) => a.step_order === stepOrder && a.consent_state === consentState
  );

  for (const rule of scoped) {
    const matched = events.filter(
      (e) =>
        e.vendor === rule.vendor &&
        (rule.tag_id === "*" || e.tag_id === rule.tag_id) &&
        e.event_name.toLowerCase() === rule.event_name.toLowerCase()
    );

    // 1. Forbidden vendor/event check (Pre-Consent or Reject All)
    if (rule.forbidden) {
      const offending = matched.filter((e) =>
        e.vendor === "ga4" ? isConsentGrantedInState(e.consent_mode_v2) : true
      );
      if (offending.length > 0) {
        const category: IncidentCategory =
          consentState === "reject_all" ? "reject_leak" : "pre_consent_leak";
        violations.push({
          step_order: stepOrder,
          category,
          severity: "critical",
          vendor: rule.vendor,
          tag_id: offending[0]?.tag_id ?? rule.tag_id,
          event_name: rule.event_name,
          expected: { forbidden: true, consent_state: consentState },
          observed: { fires: offending.length, sample_url: offending[0]?.request_url_sanitized },
          message: `${rule.vendor.toUpperCase()} (${rule.tag_id}) fired forbidden event "${rule.event_name}" in ${consentState}.`,
        });
      }
      continue;
    }

    // 2. Required event presence check
    if (matched.length === 0) {
      violations.push({
        step_order: stepOrder,
        category: "missing_event",
        severity: "critical",
        vendor: rule.vendor,
        tag_id: rule.tag_id,
        event_name: rule.event_name,
        expected: { vendor: rule.vendor, tag_id: rule.tag_id, event_name: rule.event_name },
        observed: {
          events_seen_in_step: events.map((e) => `${e.vendor}:${e.event_name}`),
        },
        message: `Expected ${rule.vendor.toUpperCase()} (${rule.tag_id}) event "${rule.event_name}" did not fire on step ${stepOrder}.`,
      });
      continue;
    }

    // 3. Duplicate-fire guard
    const maxAllowed = Math.max(1, rule.max_fires);
    if (matched.length > maxAllowed) {
      violations.push({
        step_order: stepOrder,
        category: "duplicate_fire",
        severity: "warning",
        vendor: rule.vendor,
        tag_id: rule.tag_id,
        event_name: rule.event_name,
        expected: { max_fires: maxAllowed },
        observed: { actual_fires: matched.length },
        message: `${rule.vendor.toUpperCase()} (${rule.tag_id}) fired "${rule.event_name}" ${matched.length} times (max allowed: ${maxAllowed}).`,
      });
    }

    // 4. Required non-null parameter contract
    const primaryHit = matched[0]!;
    const missingOrInvalid: Array<{ key: string; rule: ParamValidationRule; got: unknown }> = [];
    for (const reqParam of rule.required_params) {
      const actual = extractParamValue(primaryHit, reqParam.key);
      if (!validateParam(actual, reqParam.rule)) {
        missingOrInvalid.push({ key: reqParam.key, rule: reqParam.rule, got: actual });
      }
    }

    if (missingOrInvalid.length > 0) {
      violations.push({
        step_order: stepOrder,
        category: "param_drop",
        severity: "critical",
        vendor: rule.vendor,
        tag_id: primaryHit.tag_id,
        event_name: primaryHit.event_name,
        expected: { required_params: rule.required_params },
        observed: {
          failed_params: missingOrInvalid,
          captured_params: primaryHit.params,
        },
        message: `${rule.vendor.toUpperCase()} "${rule.event_name}" failed parameter checks: ${missingOrInvalid
          .map((m) => `${m.key} (${m.rule})`)
          .join(", ")}.`,
      });
    }
  }

  return violations;
}
