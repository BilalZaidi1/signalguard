import type { TelemetryEvent } from "../types.ts";
import { sanitizeUrl, scrubStringValue } from "../redaction/pii-scrubber.ts";
import { decodeConsentModeV2 } from "./consent-mode.ts";

const GA4_STANDARD_HOST = /(^|\.)google-analytics\.com$/i;
const GOOGLE_ADS_REGEX =
  /googleadservices\.com\/pagead\/conversion|googleads\.g\.doubleclick\.net\/pagead\/viewthroughconversion/i;
const META_PIXEL_REGEX = /(^|\.)facebook\.com\/tr\/?$/i;
const TIKTOK_PIXEL_REGEX = /analytics\.tiktok\.com\/api\/v2\/pixel/i;

function parseNumber(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function sanitizeParamsRecord(
  entries: Iterable<[string, string]>
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of entries) {
    out[k] = scrubStringValue(k, v);
  }
  return out;
}

export function parseTelemetryRequest(
  rawUrl: string,
  method: string,
  postData: string | null,
  timestampMs = Date.now()
): TelemetryEvent[] {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return [];
  }

  const sanitizedUrl = sanitizeUrl(rawUrl);
  const queryParams = Object.fromEntries(url.searchParams.entries());

  // 1. GA4 (Standard Google Analytics or First-Party sGTM /g/collect)
  const isGa4Path = /\/(g|mp)\/collect$/i.test(url.pathname);
  const isGa4Standard = GA4_STANDARD_HOST.test(url.hostname) && isGa4Path;
  const isFirstPartySgtm =
    !isGa4Standard &&
    isGa4Path &&
    queryParams["v"] === "2" &&
    typeof queryParams["tid"] === "string" &&
    queryParams["tid"].startsWith("G-");

  if (isGa4Standard || isFirstPartySgtm) {
    const eventLines =
      method.toUpperCase() === "POST" && postData && postData.trim().length > 0
        ? postData
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        : [""];

    const events: TelemetryEvent[] = [];
    for (const line of eventLines) {
      const merged = new URLSearchParams(url.search);
      if (line) {
        const lineParams = new URLSearchParams(line);
        lineParams.forEach((v, k) => merged.set(k, v));
      }

      const tagId = merged.get("tid") || "UNKNOWN_GA4";
      const eventName = merged.get("en") || "page_view";
      const cm = decodeConsentModeV2(merged.get("gcs"), merged.get("gcd"));

      events.push({
        vendor: "ga4",
        endpoint_type: isFirstPartySgtm ? "first_party_sgtm" : "standard",
        tag_id: tagId,
        event_name: eventName,
        event_id: merged.get("ep.event_id") || merged.get("ep.transaction_id") || null,
        value: parseNumber(merged.get("epn.value") || merged.get("ep.value")),
        currency: merged.get("ep.currency") || merged.get("cu") || null,
        transaction_id: merged.get("ep.transaction_id") || null,
        consent_mode_v2: cm,
        request_url_sanitized: sanitizedUrl,
        params: sanitizeParamsRecord(merged.entries()),
        timestamp_ms: timestampMs,
      });
    }
    return events;
  }

  // 2. Google Ads Conversion / Remarketing
  if (GOOGLE_ADS_REGEX.test(`${url.hostname}${url.pathname}`)) {
    const pathMatch = url.pathname.match(/conversion\/(\d+)/i);
    const tagId = pathMatch?.[1] ? `AW-${pathMatch[1]}` : queryParams["id"] || "UNKNOWN_AW";
    const cm = decodeConsentModeV2(url.searchParams.get("gcs"), url.searchParams.get("gcd"));

    return [
      {
        vendor: "google_ads",
        endpoint_type: "standard",
        tag_id: tagId,
        event_name: url.searchParams.get("label")
          ? `conversion:${url.searchParams.get("label")}`
          : "remarketing_ping",
        event_id: url.searchParams.get("oid") || null,
        value: parseNumber(url.searchParams.get("value")),
        currency: url.searchParams.get("currency_code") || null,
        transaction_id: url.searchParams.get("oid") || null,
        consent_mode_v2: cm,
        request_url_sanitized: sanitizedUrl,
        params: sanitizeParamsRecord(url.searchParams.entries()),
        timestamp_ms: timestampMs,
      },
    ];
  }

  // 3. Meta Pixel (facebook.com/tr)
  if (META_PIXEL_REGEX.test(`${url.hostname}${url.pathname}`)) {
    const merged = new URLSearchParams(url.search);
    if (method.toUpperCase() === "POST" && postData && !postData.trim().startsWith("{")) {
      const bodyParams = new URLSearchParams(postData);
      bodyParams.forEach((v, k) => merged.set(k, v));
    }

    const eventName = merged.get("ev");
    if (!eventName || eventName === "Microdata") {
      return [];
    }

    return [
      {
        vendor: "meta_pixel",
        endpoint_type: "standard",
        tag_id: merged.get("id") || "UNKNOWN_META",
        event_name: eventName,
        event_id: merged.get("eid") || merged.get("event_id") || null,
        value: parseNumber(merged.get("cd[value]")),
        currency: merged.get("cd[currency]") || null,
        transaction_id: merged.get("cd[order_id]") || null,
        consent_mode_v2: null,
        request_url_sanitized: sanitizedUrl,
        params: sanitizeParamsRecord(merged.entries()),
        timestamp_ms: timestampMs,
      },
    ];
  }

  // 4. TikTok Pixel (analytics.tiktok.com/api/v2/pixel)
  if (TIKTOK_PIXEL_REGEX.test(`${url.hostname}${url.pathname}`)) {
    let payload: Record<string, unknown> = {};
    if (postData) {
      try {
        payload = JSON.parse(postData) as Record<string, unknown>;
      } catch {
        payload = {};
      }
    }

    const context = (payload["context"] as Record<string, unknown> | undefined) ?? {};
    const pixel = (context["pixel"] as Record<string, unknown> | undefined) ?? {};
    const props = (payload["properties"] as Record<string, unknown> | undefined) ?? {};

    const tagId = String(pixel["code"] || url.searchParams.get("sdkid") || "UNKNOWN_TT");
    const eventName = String(payload["event"] || url.searchParams.get("event") || "Pageview");

    return [
      {
        vendor: "tiktok_pixel",
        endpoint_type: "standard",
        tag_id: tagId,
        event_name: eventName,
        event_id: typeof payload["event_id"] === "string" ? payload["event_id"] : null,
        value: parseNumber(props["value"] as string | number | undefined),
        currency: typeof props["currency"] === "string" ? props["currency"] : null,
        transaction_id: null,
        consent_mode_v2: null,
        request_url_sanitized: sanitizedUrl,
        params: sanitizeParamsRecord(url.searchParams.entries()),
        timestamp_ms: timestampMs,
      },
    ];
  }

  return [];
}
