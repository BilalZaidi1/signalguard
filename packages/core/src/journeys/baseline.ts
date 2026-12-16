import type { BaselineAssertion, RequiredParamAssertion } from "../scoring/assertions.ts";
import type { TelemetryEvent, VendorType } from "../types.ts";

/** Landing-page events that must never fire before consent. Checked at step 0 (pre-consent). */
const PRE_CONSENT_GUARDS: { vendor: VendorType; event_name: string }[] = [
  { vendor: "meta_pixel", event_name: "PageView" },
  { vendor: "tiktok_pixel", event_name: "Pageview" },
  { vendor: "ga4", event_name: "page_view" },
];

const COMMERCE_EVENTS = /^(add_to_cart|addtocart|begin_checkout|initiatecheckout|purchase|placeanorder|completepayment|view_item|viewcontent|conversion|lead|generate_lead|submitform)$/i;

export interface SuggestedAssertion extends BaselineAssertion {
  /** Shown in the builder so the user knows why the rule exists. */
  reason: string;
  /** Present at calibration time, so the builder can show what was actually seen. */
  observed_count: number;
}

function requiredParamsFor(ev: TelemetryEvent): RequiredParamAssertion[] {
  const out: RequiredParamAssertion[] = [];
  const commerce = COMMERCE_EVENTS.test(ev.event_name);
  if (ev.value !== null && ev.value > 0) out.push({ key: "value", rule: "numeric_gt_zero" });
  if (ev.currency) out.push({ key: "currency", rule: "iso_4217" });
  if (ev.event_id) out.push({ key: "event_id", rule: "non_empty_string" });
  if (ev.transaction_id) out.push({ key: "transaction_id", rule: "non_empty_string" });
  // Commerce events without value/currency are flagged by the builder, not silently required.
  return commerce || out.length > 0 ? out : [];
}

/**
 * Turn the events captured during calibration into baseline assertions.
 * Step 0 gets forbidden pre-consent guards; steps 1..N require each distinct
 * vendor/tag/event that fired, with the parameters it carried.
 */
export function suggestBaselineAssertions(stepEvents: Record<number, TelemetryEvent[]>): SuggestedAssertion[] {
  const out: SuggestedAssertion[] = [];

  const landing = stepEvents[0] ?? [];
  for (const g of PRE_CONSENT_GUARDS) {
    const seen = landing.filter((e) => e.vendor === g.vendor && e.event_name.toLowerCase() === g.event_name.toLowerCase());
    out.push({
      step_order: 0,
      consent_state: "pre_consent",
      vendor: g.vendor,
      tag_id: "*",
      event_name: g.event_name,
      required_params: [],
      max_fires: 0,
      forbidden: true,
      observed_count: seen.length,
      reason: seen.length > 0 ? "Already fires before consent: this is a live leak." : "Guards against a future pre-consent leak.",
    });
  }

  const steps = Object.keys(stepEvents).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  for (const step of steps) {
    const groups = new Map<string, TelemetryEvent[]>();
    for (const ev of stepEvents[step] ?? []) {
      const key = `${ev.vendor}|${ev.tag_id}|${ev.event_name.toLowerCase()}`;
      groups.set(key, [...(groups.get(key) ?? []), ev]);
    }
    for (const evs of groups.values()) {
      const first = evs[0]!;
      out.push({
        step_order: step,
        consent_state: "accept_all",
        vendor: first.vendor,
        tag_id: first.tag_id,
        event_name: first.event_name,
        required_params: requiredParamsFor(first),
        max_fires: evs.length,
        forbidden: false,
        observed_count: evs.length,
        reason: evs.length > 1 ? `Fired ${evs.length}× during calibration; more than that is flagged as duplicate.` : "Fired once during calibration.",
      });
    }
  }
  return out;
}

/** Strip builder-only fields before saving to journeys.baseline_assertions. */
export function toStoredAssertions(list: SuggestedAssertion[]): BaselineAssertion[] {
  return list.map(({ reason: _r, observed_count: _o, ...a }) => a);
}
