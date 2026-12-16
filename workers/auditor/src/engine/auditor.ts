import type { Browser, BrowserContext, Page } from "playwright";
import { installEvaluateShim } from "./browser-shim.ts";
import {
  assertPublicHostnameDns,
  computeAuditScoreAndFindings,
  normalizeAndValidateTargetUrl,
  parseTelemetryRequest,
  scrubObjectDeep,
  type CookieMetadata,
  type DecodedConsentModeV2,
  type PhaseResult,
  type TelemetryEvent,
  type ThreeStateAuditReport,
} from "@signalguard/core";
import { detectAndClickCmp } from "../cmp/registry.ts";

export interface PhaseCallbackPayload {
  step: number;
  code: string;
  label: string;
  elapsed_ms: number;
  cmp_detected?: string | null;
}

export interface AuditRunOptions {
  targetUrl: string;
  region?: "eu" | "us" | "uk";
  customUserAgent?: string;
  customHeader?: { key: string; value: string };
  onPhase?: (payload: PhaseCallbackPayload) => void;
}

async function detectWafChallenge(
  page: Page,
  httpStatus: number | null,
  headers: Record<string, string>
): Promise<string | null> {
  if (headers["cf-mitigated"] === "challenge") {
    return "Cloudflare Managed Challenge";
  }
  const title = (await page.title().catch(() => "")).toLowerCase();
  const hasTurnstile = await page
    .locator('#challenge-running, .cf-turnstile, iframe[src*="challenges.cloudflare.com"]')
    .first()
    .isVisible({ timeout: 200 })
    .catch(() => false);

  if (hasTurnstile || title.includes("just a moment") || title.includes("attention required")) {
    return "Cloudflare Turnstile / Bot Fight";
  }
  if ((httpStatus === 403 || httpStatus === 429) && title.includes("access denied")) {
    return headers["server"]?.toLowerCase().includes("akamai")
      ? "Akamai Bot Manager"
      : `HTTP ${httpStatus} WAF Block`;
  }
  return null;
}

async function attachSsrfNavigationGuard(context: BrowserContext): Promise<void> {
  await context.route("**/*", async (route) => {
    const req = route.request();
    if (req.isNavigationRequest()) {
      try {
        const parsed = normalizeAndValidateTargetUrl(req.url());
        await assertPublicHostnameDns(parsed.hostname);
      } catch {
        await route.abort("blockedbyclient");
        return;
      }
    }
    await route.continue();
  });
}

async function captureDataLayer(page: Page): Promise<Array<Record<string, unknown>>> {
  const raw = await page
    .evaluate(() => {
      const dl = (window as unknown as { dataLayer?: unknown[] }).dataLayer;
      if (!Array.isArray(dl)) return [];
      return dl.slice(0, 60).map((entry) => {
        try {
          return JSON.parse(JSON.stringify(entry)) as Record<string, unknown>;
        } catch {
          return { unserializable: true };
        }
      });
    })
    .catch(() => []);

  return scrubObjectDeep(raw);
}

async function captureCookieMetadata(context: BrowserContext): Promise<CookieMetadata[]> {
  const cookies = await context.cookies().catch(() => []);
  return cookies.map((c) => ({
    name: c.name,
    domain: c.domain,
    path: c.path,
    httpOnly: c.httpOnly,
    secure: c.secure,
    sameSite: c.sameSite,
  }));
}

function summarizeConsentMode(events: TelemetryEvent[]): DecodedConsentModeV2 | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const cm = events[i]?.consent_mode_v2;
    if (cm) return cm;
  }
  return null;
}

async function executeSinglePhase(
  browser: Browser,
  targetUrl: string,
  phase: "pre_consent" | "reject_all" | "accept_all",
  options: AuditRunOptions
): Promise<{ result: PhaseResult; cmpDetected: string | null; wafSignature: string | null }> {
  const phaseStart = Date.now();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent:
      options.customUserAgent ||
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    extraHTTPHeaders: options.customHeader
      ? { [options.customHeader.key]: options.customHeader.value }
      : undefined,
  });
  await installEvaluateShim(context);

  const events: TelemetryEvent[] = [];

  try {
    await attachSsrfNavigationGuard(context);
    const page = await context.newPage();

    page.on("request", (req) => {
      const parsed = parseTelemetryRequest(req.url(), req.method(), req.postData());
      if (parsed.length > 0) {
        events.push(...parsed);
      }
    });

    const response = await page.goto(targetUrl, {
      waitUntil: "domcontentloaded",
      timeout: 12000,
    });

    const httpStatus = response?.status() ?? null;
    const responseHeaders = response?.headers() ?? {};

    // Allow initial deferred scripts / CMP banners to render
    await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});

    const wafSignature = await detectWafChallenge(page, httpStatus, responseHeaders);
    if (wafSignature) {
      return {
        cmpDetected: null,
        wafSignature,
        result: {
          phase,
          state: "waf_blocked",
          cookies_set: [],
          events: [],
          data_layer_events: [],
          consent_mode_summary: null,
          elapsed_ms: Date.now() - phaseStart,
        },
      };
    }

    if (phase === "pre_consent") {
      const cmpCheck = await detectAndClickCmp(page, "detect_only");
      return {
        cmpDetected: cmpCheck.detected,
        wafSignature: null,
        result: {
          phase,
          state: "completed",
          cookies_set: await captureCookieMetadata(context),
          events,
          data_layer_events: await captureDataLayer(page),
          consent_mode_summary: summarizeConsentMode(events),
          elapsed_ms: Date.now() - phaseStart,
        },
      };
    }

    // For Reject All and Accept All, clear pre-click events so we isolate post-interaction behavior
    const clickAction = phase === "reject_all" ? "reject" : "accept";
    const cmpRes = await detectAndClickCmp(page, clickAction);

    if (!cmpRes.detected) {
      return {
        cmpDetected: null,
        wafSignature: null,
        result: {
          phase,
          state: "no_cmp_detected",
          cookies_set: [],
          events: [],
          data_layer_events: [],
          consent_mode_summary: null,
          elapsed_ms: Date.now() - phaseStart,
        },
      };
    }

    if (!cmpRes.clicked) {
      return {
        cmpDetected: cmpRes.detected,
        wafSignature: null,
        result: {
          phase,
          state: "cmp_interaction_failed",
          cookies_set: await captureCookieMetadata(context),
          events: [],
          data_layer_events: [],
          consent_mode_summary: null,
          elapsed_ms: Date.now() - phaseStart,
        },
      };
    }

    // Reset event buffer to isolate post-click network emissions
    events.length = 0;
    await page.waitForTimeout(phase === "reject_all" ? 3500 : 4500);

    return {
      cmpDetected: cmpRes.detected,
      wafSignature: null,
      result: {
        phase,
        state: "completed",
        cookies_set: await captureCookieMetadata(context),
        events,
        data_layer_events: await captureDataLayer(page),
        consent_mode_summary: summarizeConsentMode(events),
        elapsed_ms: Date.now() - phaseStart,
      },
    };
  } finally {
    await context.close().catch(() => {});
  }
}

export async function runThreeStateAudit(
  browser: Browser,
  options: AuditRunOptions
): Promise<ThreeStateAuditReport> {
  const startedAt = Date.now();
  const parsedUrl = normalizeAndValidateTargetUrl(options.targetUrl);
  await assertPublicHostnameDns(parsedUrl.hostname);

  const region = options.region ?? "eu";

  options.onPhase?.({
    step: 1,
    code: "BROWSER_LAUNCHED",
    label: `Launching isolated ${region.toUpperCase()} headless browser`,
    elapsed_ms: Date.now() - startedAt,
  });

  // Phase 1: PRE_CONSENT
  const pre = await executeSinglePhase(browser, parsedUrl.toString(), "pre_consent", options);

  if (pre.wafSignature) {
    const emptyPhase = (phase: "reject_all" | "accept_all"): PhaseResult => ({
      phase,
      state: "waf_blocked",
      cookies_set: [],
      events: [],
      data_layer_events: [],
      consent_mode_summary: null,
      elapsed_ms: 0,
    });
    return {
      target_url: parsedUrl.toString(),
      hostname: parsedUrl.hostname,
      proxy_region: region,
      status: "waf_blocked",
      health_score: 0,
      cmp_detected: null,
      waf_signature: pre.wafSignature,
      duration_ms: Date.now() - startedAt,
      created_at: new Date().toISOString(),
      consent_results: {
        pre_consent: pre.result,
        reject_all: emptyPhase("reject_all"),
        accept_all: emptyPhase("accept_all"),
      },
      findings: [],
    };
  }

  options.onPhase?.({
    step: 2,
    code: "PRE_CONSENT_DONE",
    label: "Inspected Pre-Consent network requests & cookies",
    elapsed_ms: Date.now() - startedAt,
    cmp_detected: pre.cmpDetected,
  });

  // Phase 2: REJECT_ALL (only run if a CMP banner was detected or suspected)
  const rej = await executeSinglePhase(browser, parsedUrl.toString(), "reject_all", options);
  const resolvedCmp = pre.cmpDetected ?? rej.cmpDetected;

  options.onPhase?.({
    step: 3,
    code: "REJECT_ALL_DONE",
    label: resolvedCmp
      ? `Executed Reject All on ${resolvedCmp}`
      : "No CMP banner detected — skipped Reject All",
    elapsed_ms: Date.now() - startedAt,
    cmp_detected: resolvedCmp,
  });

  // Phase 3: ACCEPT_ALL
  const acc = await executeSinglePhase(browser, parsedUrl.toString(), "accept_all", options);
  const finalCmp = resolvedCmp ?? acc.cmpDetected;

  options.onPhase?.({
    step: 4,
    code: "ACCEPT_ALL_DONE",
    label: finalCmp
      ? `Executed Accept All & captured window.dataLayer`
      : "Completed baseline inspection",
    elapsed_ms: Date.now() - startedAt,
    cmp_detected: finalCmp,
  });

  const scored = computeAuditScoreAndFindings(pre.result, rej.result, acc.result, finalCmp);

  options.onPhase?.({
    step: 5,
    code: "SCORING_COMPLETE",
    label: "Decoded Consent Mode v2 (gcs/gcd) & scored health",
    elapsed_ms: Date.now() - startedAt,
  });

  return {
    target_url: parsedUrl.toString(),
    hostname: parsedUrl.hostname,
    proxy_region: region,
    status: scored.status,
    health_score: scored.health_score,
    cmp_detected: finalCmp,
    waf_signature: null,
    duration_ms: Date.now() - startedAt,
    created_at: new Date().toISOString(),
    consent_results: {
      pre_consent: pre.result,
      reject_all: rej.result,
      accept_all: acc.result,
    },
    findings: scored.findings,
  };
}
