import type { Browser } from "playwright";
import { installEvaluateShim } from "./browser-shim.ts";
import {
  assertPublicHostnameDns,
  normalizeAndValidateTargetUrl,
  parseTelemetryRequest,
  type TelemetryEvent,
  type LlmConfig,
} from "@signalguard/core";
import { resolveSelectorWithGpt, type CompiledSelector } from "./ai-selectors.ts";
import { extractPrunedInteractiveDom } from "./dom-extractor.ts";
import { performAction, type JourneyStep } from "./journey-runner.ts";

export const MAX_CALIBRATION_STEPS = 6;

export interface CalibrationInput {
  startUrl: string;
  instructions: string[];
  customUserAgent?: string | null;
  customHeader?: { key: string; value: string } | null;
  /** Resolved AI provider settings; null when no key is configured. */
  llm: LlmConfig | null;
}

export interface CalibrationResult {
  status: "ok" | "step_failed" | "waf_blocked" | "error";
  compiled_steps: (JourneyStep & { confidence: CompiledSelector["confidence"] })[];
  step_events: Record<number, TelemetryEvent[]>;
  failed_step: { order: number; instruction: string; reason: string } | null;
  final_url: string | null;
  duration_ms: number;
}

/** Overridable for tests only (never from request input). */
export interface CalibrationDeps {
  resolveSelector: (naturalDesc: string, prunedDomJson: string) => Promise<CompiledSelector | null>;
  assertTarget: (url: string) => Promise<URL>;
}

export function defaultCalibrationDeps(llm: LlmConfig | null): CalibrationDeps {
  return {
    resolveSelector: (naturalDesc, prunedDomJson) =>
      llm ? resolveSelectorWithGpt({ llm, naturalDesc, prunedDomJson, maxRetries: 1 }) : Promise.resolve(null),
    assertTarget: async (url) => {
      const u = normalizeAndValidateTargetUrl(url);
      await assertPublicHostnameDns(u.hostname);
      return u;
    },
  };
}

/**
 * Calibration dry run: load the start URL, compile each plain-English step into a selector
 * against the live DOM (one LLM call per step), execute it, and record which tracking
 * events fired on the landing page (step 0) and after each step.
 */
export async function calibrateJourney(
  browser: Browser,
  input: CalibrationInput,
  deps: CalibrationDeps = defaultCalibrationDeps(input.llm)
): Promise<CalibrationResult> {
  const startedAt = Date.now();
  const instructions = input.instructions.map((s) => s.trim()).filter(Boolean).slice(0, MAX_CALIBRATION_STEPS);
  const stepEvents: Record<number, TelemetryEvent[]> = { 0: [] };
  const compiled: CalibrationResult["compiled_steps"] = [];
  let active = 0;

  const done = (status: CalibrationResult["status"], failed: CalibrationResult["failed_step"], finalUrl: string | null): CalibrationResult => ({
    status,
    compiled_steps: compiled,
    step_events: stepEvents,
    failed_step: failed,
    final_url: finalUrl,
    duration_ms: Date.now() - startedAt,
  });

  let target: URL;
  try {
    target = await deps.assertTarget(input.startUrl);
  } catch (err) {
    return done("error", { order: 0, instruction: "Open start URL", reason: err instanceof Error ? err.message : "Invalid URL" }, null);
  }

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent:
      input.customUserAgent ||
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    extraHTTPHeaders: input.customHeader ? { [input.customHeader.key]: input.customHeader.value } : undefined,
  });
  await installEvaluateShim(context);

  try {
    await context.route("**/*", async (route) => {
      if (route.request().isNavigationRequest()) {
        try {
          await deps.assertTarget(route.request().url());
        } catch {
          await route.abort("blockedbyclient");
          return;
        }
      }
      await route.continue();
    });

    const page = await context.newPage();
    page.on("request", (req) => {
      const parsed = parseTelemetryRequest(req.url(), req.method(), req.postData());
      if (parsed.length > 0) (stepEvents[active] ??= []).push(...parsed);
    });

    const res = await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 15_000 });
    await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => {});
    const title = (await page.title().catch(() => "")).toLowerCase();
    if (res?.headers()["cf-mitigated"] === "challenge" || title.includes("just a moment")) {
      return done("waf_blocked", { order: 0, instruction: "Open start URL", reason: "Bot challenge page (WAF). Add a custom user agent or allowlist header." }, page.url());
    }

    for (let i = 0; i < instructions.length; i++) {
      const order = i + 1;
      const instruction = instructions[i]!;
      active = order;
      stepEvents[order] = [];

      const dom = await extractPrunedInteractiveDom(page, 12_000);
      const sel = await deps.resolveSelector(instruction, dom);
      if (!sel) {
        return done("step_failed", { order, instruction, reason: "Could not find a matching element on the page." }, page.url());
      }
      const step: JourneyStep = {
        order,
        natural_desc: instruction,
        action: sel.action,
        primary_selector: sel.primary_selector,
        fallback_selector: sel.fallback_selector,
        input_value: sel.input_value,
      };
      try {
        await performAction(page, step, step.primary_selector);
      } catch {
        try {
          await performAction(page, step, step.fallback_selector);
        } catch (err) {
          compiled.push({ ...step, confidence: sel.confidence });
          return done("step_failed", { order, instruction, reason: `Element found but the ${sel.action} failed: ${err instanceof Error ? err.message.split("\n")[0] : "unknown error"}` }, page.url());
        }
      }
      compiled.push({ ...step, confidence: sel.confidence });
      await page.waitForTimeout(3_500);
    }
    return done("ok", null, page.url());
  } catch (err) {
    return done("error", { order: active, instruction: instructions[active - 1] ?? "Open start URL", reason: err instanceof Error ? err.message.split("\n")[0]! : "Unexpected error" }, null);
  } finally {
    await context.close().catch(() => {});
  }
}
