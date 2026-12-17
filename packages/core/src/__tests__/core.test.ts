import { resolveLlmConfig, extractJsonObject } from "../llm.ts";
import { describe, expect, it } from "vitest";
import {
  computeAuditScoreAndFindings,
  decodeConsentModeV2,
  isConsentGrantedInState,
  evaluateBaselineAssertions,
  isPrivateIpv4,
  isPrivateIpv6,
  normalizeAndValidateTargetUrl,
  parseTelemetryRequest,
  REDACTED_MARKER,
  sanitizeUrl,
  scrubObjectDeep,
  SsrfValidationError,
  type BaselineAssertion,
  type PhaseResult,
} from "../index.ts";

describe("Consent Mode v2 Decoder (gcs / gcd)", () => {
  it("decodes all four gcs basic consent combinations", () => {
    expect(decodeConsentModeV2("G100")?.gcs_decoded).toEqual({
      ad_storage: "denied",
      analytics_storage: "denied",
    });
    expect(decodeConsentModeV2("G111")?.gcs_decoded).toEqual({
      ad_storage: "granted",
      analytics_storage: "granted",
    });
  });

  it("decodes granular gcd v2 states accurately", () => {
    const deniedDefault = decodeConsentModeV2("G100", "11p1p1p1p5");
    expect(deniedDefault?.gcd_decoded).toEqual({
      ad_storage: "denied_default",
      analytics_storage: "denied_default",
      ad_user_data: "denied_default",
      ad_personalization: "denied_default",
    });

    const postAccept = decodeConsentModeV2("G111", "11r1r1r1r5");
    expect(postAccept?.gcd_decoded?.ad_user_data).toBe("denied_to_granted");
    expect(postAccept?.gcd_decoded?.ad_personalization).toBe("denied_to_granted");
  });

  it("treats a denial set only by an update (m) as denied, not unknown", () => {
    const updateOnly = decodeConsentModeV2(null, "11m1m1m1m5");
    expect(updateOnly?.gcd_decoded?.ad_storage).toBe("denied_update_only");
    expect(isConsentGrantedInState(updateOnly)).toBe(false);
  });
});

describe("Vendor Telemetry Parsers", () => {
  it("splits batched GA4 POST /g/collect payloads into atomic events", () => {
    const url = "https://region1.google-analytics.com/g/collect?v=2&tid=G-ABC12345&gcs=G111&gcd=11r1r1r1r5";
    const body = "en=page_view&_p=1\r\nen=add_to_cart&epn.value=149.50&ep.currency=USD";

    const events = parseTelemetryRequest(url, "POST", body);
    expect(events).toHaveLength(2);
    expect(events[0]?.event_name).toBe("page_view");
    expect(events[1]?.event_name).toBe("add_to_cart");
    expect(events[1]?.value).toBe(149.5);
    expect(events[1]?.currency).toBe("USD");
    expect(events[1]?.endpoint_type).toBe("standard");
  });

  it("identifies first-party sGTM GA4 endpoints cleanly", () => {
    const url = "https://metrics.acmeshop.com/g/collect?v=2&tid=G-SGTM999&en=begin_checkout&gcs=G111";
    const events = parseTelemetryRequest(url, "GET", null);
    expect(events).toHaveLength(1);
    expect(events[0]?.endpoint_type).toBe("first_party_sgtm");
    expect(events[0]?.tag_id).toBe("G-SGTM999");
  });

  it("extracts Meta Pixel event_id, value, and currency while ignoring Microdata", () => {
    const atc = parseTelemetryRequest(
      "https://www.facebook.com/tr/?id=9988776655&ev=AddToCart&eid=evt_123&cd[value]=89.99&cd[currency]=EUR",
      "GET",
      null
    );
    expect(atc).toHaveLength(1);
    expect(atc[0]?.event_id).toBe("evt_123");
    expect(atc[0]?.value).toBe(89.99);
    expect(atc[0]?.currency).toBe("EUR");

    const micro = parseTelemetryRequest(
      "https://www.facebook.com/tr/?id=9988776655&ev=Microdata",
      "GET",
      null
    );
    expect(micro).toHaveLength(0);
  });
});

describe("Zero-PII Synchronous Redaction", () => {
  it("redacts sensitive query keys, raw emails, and phone numbers while preserving Pixel IDs", () => {
    const raw =
      "https://www.facebook.com/tr/?id=123456789012345&ev=Lead&em=hashedval&ud[em]=jane@example.com&custom=call+14155552671";
    const cleaned = sanitizeUrl(raw);

    expect(cleaned).toContain("id=123456789012345");
    expect(cleaned).not.toContain("jane@example.com");
    expect(cleaned).not.toContain("hashedval");
    expect(cleaned).toContain(encodeURIComponent(REDACTED_MARKER));
  });

  it("recursively scrubs nested dataLayer objects", () => {
    const scrubbed = scrubObjectDeep({
      event: "purchase",
      user_email: "buyer@shop.com",
      nested: { note: "contact support@shop.com", ph: "5551234567" },
    });
    expect(scrubbed.user_email).toBe(REDACTED_MARKER);
    expect(scrubbed.nested.note).toContain(REDACTED_MARKER);
    expect(scrubbed.nested.ph).toBe(REDACTED_MARKER);
  });
});

describe("SSRF Security Gate", () => {
  it("blocks localhost, metadata IP, and private IPv4/IPv6 ranges", () => {
    expect(isPrivateIpv4("127.0.0.1")).toBe(true);
    expect(isPrivateIpv4("169.254.169.254")).toBe(true);
    expect(isPrivateIpv4("10.20.30.40")).toBe(true);
    expect(isPrivateIpv4("172.16.0.5")).toBe(true);
    expect(isPrivateIpv4("192.168.1.1")).toBe(true);
    expect(isPrivateIpv4("93.184.216.34")).toBe(false);

    expect(isPrivateIpv6("::1")).toBe(true);
    expect(isPrivateIpv6("fe80::1")).toBe(true);
    expect(isPrivateIpv6("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);

    expect(() => normalizeAndValidateTargetUrl("http://169.254.169.254/latest/meta-data")).toThrow(
      SsrfValidationError
    );
    expect(() => normalizeAndValidateTargetUrl("http://localhost:3000")).toThrow(SsrfValidationError);
  });
});

describe("Deterministic 0-100 Health Score & Baseline Assertions", () => {
  const mkPhase = (
    phase: PhaseResult["phase"],
    events: PhaseResult["events"],
    state: PhaseResult["state"] = "completed"
  ): PhaseResult => ({
    phase,
    state,
    cookies_set: [],
    events,
    data_layer_events: [],
    consent_mode_summary: events[0]?.consent_mode_v2 ?? null,
    elapsed_ms: 1000,
  });

  it("deducts -35 for Meta Pre-Consent leak and -30 for Reject All leak", () => {
    const metaHit = parseTelemetryRequest(
      "https://www.facebook.com/tr/?id=111222333&ev=PageView",
      "GET",
      null
    );
    const result = computeAuditScoreAndFindings(
      mkPhase("pre_consent", metaHit),
      mkPhase("reject_all", metaHit),
      mkPhase("accept_all", metaHit),
      "Cookiebot"
    );

    expect(result.health_score).toBe(35);
    expect(result.status).toBe("failed");
    expect(result.findings.map((f) => f.code)).toEqual([
      "CRITICAL_PRE_CONSENT_LEAK",
      "CRITICAL_REJECT_LEAK",
    ]);
  });

  it("flags dropped numeric value parameter on AddToCart baseline assertion", () => {
    const badMetaHit = parseTelemetryRequest(
      "https://www.facebook.com/tr/?id=111222333&ev=AddToCart&eid=e1&cd[value]=0&cd[currency]=USD",
      "GET",
      null
    );
    const assertions: BaselineAssertion[] = [
      {
        step_order: 2,
        consent_state: "accept_all",
        vendor: "meta_pixel",
        tag_id: "111222333",
        event_name: "AddToCart",
        required_params: [
          { key: "value", rule: "numeric_gt_zero" },
          { key: "currency", rule: "iso_4217" },
          { key: "event_id", rule: "non_empty_string" },
        ],
        max_fires: 1,
        forbidden: false,
      },
    ];

    const violations = evaluateBaselineAssertions(2, "accept_all", badMetaHit, assertions);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.category).toBe("param_drop");
    expect(violations[0]?.severity).toBe("critical");
  });
});

import { buildDigestHeadline, computeNextRunAt, isDigestDue } from "../scheduling/schedule.ts";

describe("computeNextRunAt", () => {
  it("schedules daily_06 later the same day when before 06:slot", () => {
    const next = computeNextRunAt("daily_06", 17, new Date("2026-12-14T03:00:00Z"));
    expect(next.toISOString()).toBe("2026-12-14T06:17:00.000Z");
  });
  it("rolls daily_06 to the next day once the slot has passed", () => {
    const next = computeNextRunAt("daily_06", 17, new Date("2026-12-14T06:17:00Z"));
    expect(next.toISOString()).toBe("2026-12-15T06:17:00.000Z");
  });
  it("uses the next 6-hour slot for every_6h", () => {
    const next = computeNextRunAt("every_6h", 5, new Date("2026-12-14T13:00:00Z"));
    expect(next.toISOString()).toBe("2026-12-14T18:05:00.000Z");
  });
  it("wraps every_12h past midnight across month boundaries", () => {
    const next = computeNextRunAt("every_12h", 0, new Date("2026-12-31T19:00:00Z"));
    expect(next.toISOString()).toBe("2027-01-01T06:00:00.000Z");
  });
});

describe("isDigestDue", () => {
  // 2026-12-14 is a Monday.
  it("fires at Monday 08:00 in the workspace time zone", () => {
    expect(isDigestDue("MON_08", "Europe/Berlin", new Date("2026-12-14T07:30:00Z"))).toBe(true);
    expect(isDigestDue("MON_08", "Europe/Berlin", new Date("2026-12-14T08:30:00Z"))).toBe(false);
  });
  it("handles zones where Monday 08:00 is still Sunday in UTC", () => {
    expect(isDigestDue("MON_08", "Pacific/Auckland", new Date("2026-12-13T19:10:00Z"))).toBe(true);
  });
  it("falls back to UTC for an invalid zone and rejects malformed settings", () => {
    expect(isDigestDue("MON_08", "Not/AZone", new Date("2026-12-14T08:05:00Z"))).toBe(true);
    expect(isDigestDue("MONDAY", "UTC", new Date("2026-12-14T08:05:00Z"))).toBe(false);
  });
  it("builds a readable headline", () => {
    expect(
      buildDigestHeadline({
        workspaceName: "Acme",
        domainsMonitored: 10,
        domainsHealthy: 9,
        runsExecuted: 270,
        openIncidents: 1,
        incidentsResolved: 2,
        criticalLeaks: 1,
      })
    ).toBe("9 of 10 funnels verified healthy across 270 runs · 1 critical leak · 2 resolved");
  });
});

import { diffLines, normalizeHostname, PLAN_LIMITS } from "../plans.ts";

describe("plans and dashboard helpers", () => {
  it("defines monotonic plan limits", () => {
    expect(PLAN_LIMITS.free.domains).toBe(0);
    expect(PLAN_LIMITS.site.domains).toBeLessThan(PLAN_LIMITS.agency.domains);
    expect(PLAN_LIMITS.agency.activeJourneys).toBeLessThan(PLAN_LIMITS.scale.activeJourneys);
  });
  it("normalizes hostnames and rejects junk", () => {
    expect(normalizeHostname("https://Shop.Example.com/products/x?y=1")).toBe("shop.example.com");
    expect(normalizeHostname("example.co.uk")).toBe("example.co.uk");
    expect(normalizeHostname("localhost")).toBeNull();
    expect(normalizeHostname("http://10.0.0.1")).toBeNull();
    expect(normalizeHostname("   ")).toBeNull();
  });
  it("diffs lines with additions and removals", () => {
    const d = diffLines('{\n  "ev": "Purchase",\n  "value": 10\n}', '{\n  "ev": "Purchase",\n  "currency": "EUR"\n}');
    expect(d.filter((l) => l.kind === "removed").map((l) => l.text.trim())).toEqual(['"value": 10']);
    expect(d.filter((l) => l.kind === "added").map((l) => l.text.trim())).toEqual(['"currency": "EUR"']);
    expect(d.filter((l) => l.kind === "same")).toHaveLength(3);
  });
});

import { suggestBaselineAssertions, toStoredAssertions } from "../journeys/baseline.ts";

import type { TelemetryEvent } from "../types.ts";

function ev(partial: Partial<TelemetryEvent>): TelemetryEvent {
  return {
    vendor: "meta_pixel", endpoint_type: "standard", tag_id: "123", event_name: "PageView", event_id: null,
    value: null, currency: null, transaction_id: null, consent_mode_v2: null, request_url_sanitized: "https://x/tr",
    params: {}, timestamp_ms: 0, ...partial,
  };
}

describe("suggestBaselineAssertions", () => {
  const stepEvents = {
    0: [] as TelemetryEvent[],
    2: [
      ev({ event_name: "AddToCart", value: 42, currency: "EUR", event_id: "atc_1" }),
      ev({ vendor: "ga4", tag_id: "G-ABC", event_name: "add_to_cart", value: 42, currency: "EUR" }),
      ev({ vendor: "ga4", tag_id: "G-ABC", event_name: "add_to_cart", value: 42, currency: "EUR" }),
    ],
  };
  const suggested = suggestBaselineAssertions(stepEvents);

  it("adds forbidden pre-consent guards at step 0", () => {
    const guards = suggested.filter((a) => a.step_order === 0);
    expect(guards.every((a) => a.forbidden && a.consent_state === "pre_consent")).toBe(true);
    expect(guards.map((g) => g.vendor)).toContain("meta_pixel");
  });

  it("requires observed events with their parameters and tolerates observed duplicates", () => {
    const meta = suggested.find((a) => a.event_name === "AddToCart")!;
    expect(meta.required_params.map((p) => p.key).sort()).toEqual(["currency", "event_id", "value"]);
    const ga = suggested.find((a) => a.event_name === "add_to_cart")!;
    expect(ga.max_fires).toBe(2);
  });

  it("produces assertions that pass on the calibration run and fail when event_id is dropped", () => {
    const stored = toStoredAssertions(suggested);
    expect(evaluateBaselineAssertions(2, "accept_all", stepEvents[2], stored)).toEqual([]);
    const broken = [ev({ event_name: "AddToCart", value: 42, currency: "EUR" }), ...stepEvents[2].slice(1)];
    const v = evaluateBaselineAssertions(2, "accept_all", broken, stored);
    expect(v.map((x) => x.category)).toEqual(["param_drop"]);
    expect(evaluateBaselineAssertions(0, "pre_consent", [ev({})], stored).map((x) => x.category)).toEqual(["pre_consent_leak"]);
  });
});

import { JourneyDraftSchema, urlBelongsToDomain } from "../journeys/schema.ts";

describe("journey draft validation", () => {
  it("scopes start URLs to the monitored domain", () => {
    expect(urlBelongsToDomain("https://shop.example.com/p/1", "shop.example.com")).toBe(true);
    expect(urlBelongsToDomain("https://checkout.example.com/", "www.example.com")).toBe(true);
    expect(urlBelongsToDomain("https://example.com.evil.io/", "example.com")).toBe(false);
    expect(urlBelongsToDomain("javascript:alert(1)", "example.com")).toBe(false);
  });
  it("rejects drafts with too many steps", () => {
    const step = { order: 1, natural_desc: "Click add", action: "click", primary_selector: "#a", fallback_selector: "#a", input_value: null };
    const base = {
      domain_id: "00000000-0000-4000-8000-000000000000", name: "Checkout", start_url: "https://x.com",
      proxy_region: "eu", schedule_preset: "daily_06",
      assertions: [{ step_order: 1, consent_state: "accept_all", vendor: "ga4", tag_id: "G-1", event_name: "add_to_cart", required_params: [], max_fires: 1, forbidden: false }],
    };
    expect(JourneyDraftSchema.safeParse({ ...base, steps: [step] }).success).toBe(true);
    expect(JourneyDraftSchema.safeParse({ ...base, steps: Array(7).fill(step) }).success).toBe(false);
  });
});

describe("llm config", () => {
  it("falls back to OpenAI with OPENAI_API_KEY and strict schemas", () => {
    const c = resolveLlmConfig({ OPENAI_API_KEY: "sk-1" });
    expect(c).toMatchObject({ provider: "openai", baseUrl: "https://api.openai.com/v1", jsonMode: "json_schema", apiKey: "sk-1" });
  });
  it("uses Groq and OpenRouter presets with json_object mode", () => {
    expect(resolveLlmConfig({ LLM_PROVIDER: "groq", LLM_API_KEY: "g" })).toMatchObject({
      baseUrl: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b", jsonMode: "json_object",
    });
    expect(resolveLlmConfig({ LLM_PROVIDER: "OpenRouter", LLM_API_KEY: "o", LLM_MODEL: "x/y:free" })).toMatchObject({
      baseUrl: "https://openrouter.ai/api/v1", model: "x/y:free",
    });
  });
  it("returns null without a key, and ignores OPENAI_API_KEY for other providers", () => {
    expect(resolveLlmConfig({})).toBeNull();
    expect(resolveLlmConfig({ LLM_PROVIDER: "groq", OPENAI_API_KEY: "sk" })).toBeNull();
  });
  it("extracts JSON from fenced or chatty replies", () => {
    expect(extractJsonObject('Sure!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
});
