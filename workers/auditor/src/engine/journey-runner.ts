import type { Browser, Page } from "playwright";
import { installEvaluateShim } from "./browser-shim.ts";
import {
  assertPublicHostnameDns,
  evaluateBaselineAssertions,
  normalizeAndValidateTargetUrl,
  parseTelemetryRequest,
  type AssertionViolation,
  type AuditStatus,
  type BaselineAssertion,
  type TelemetryEvent,
} from "@signalguard/core";
import { extractPrunedInteractiveDom } from "./dom-extractor.ts";
import { resolveSelectorWithGpt } from "./ai-selectors.ts";
import type { LlmConfig } from "@signalguard/core";

export interface JourneyStep {
  order: number;
  natural_desc: string;
  action: "click" | "fill" | "select" | "wait" | "navigate";
  primary_selector: string;
  fallback_selector: string;
  input_value: string | null;
}

export interface SelectorHealRecord {
  step_order: number;
  old_primary: string;
  new_primary: string;
  new_fallback: string;
  healed_at: string;
}

export interface JourneyExecutionResult {
  status: AuditStatus;
  waf_signature: string | null;
  violations: AssertionViolation[];
  step_events: Record<number, TelemetryEvent[]>;
  console_errors: string[];
  selector_heal_log: SelectorHealRecord[];
  updated_steps: JourneyStep[] | null;
  duration_ms: number;
}

const OOS_REGEX = /out of stock|sold out|unavailable|notify me/i;
const CART_STEP_HINT = /cart|bag|buy|checkout|add/i;

async function isElementOutOfStock(page: Page, selector: string, stepDesc: string): Promise<boolean> {
  if (!CART_STEP_HINT.test(stepDesc)) return false;
  try {
    const loc = page.locator(selector).first();
    const exists = await loc.count();
    if (exists === 0) return false;
    const disabled = await loc.isDisabled().catch(() => false);
    const ariaDisabled = (await loc.getAttribute("aria-disabled").catch(() => null)) === "true";
    const text = (await loc.innerText().catch(() => "")) || "";
    return disabled || ariaDisabled || OOS_REGEX.test(text);
  } catch {
    return false;
  }
}

export async function performAction(page: Page, step: JourneyStep, selector: string): Promise<void> {
  if (step.action === "navigate" && step.input_value) {
    await page.goto(step.input_value, { waitUntil: "domcontentloaded", timeout: 12_000 });
    return;
  }
  if (step.action === "wait") {
    await page.waitForTimeout(Number(step.input_value) || 2000);
    return;
  }

  const loc = page.locator(selector).first();
  await loc.waitFor({ state: "visible", timeout: 6_000 });

  if (step.action === "click") {
    await loc.click({ timeout: 6_000 });
  } else if (step.action === "fill") {
    await loc.fill(step.input_value ?? "", { timeout: 6_000 });
  } else if (step.action === "select") {
    await loc.selectOption(step.input_value ?? "", { timeout: 6_000 });
  }
}

export async function runScheduledJourney(
  browser: Browser,
  params: {
    startUrl: string;
    steps: JourneyStep[];
    assertions: BaselineAssertion[];
    customUserAgent?: string | null;
    customHeader?: { key: string; value: string } | null;
    llm: LlmConfig | null;
  }
): Promise<JourneyExecutionResult> {
  const startedAt = Date.now();
  const parsedUrl = normalizeAndValidateTargetUrl(params.startUrl);
  await assertPublicHostnameDns(parsedUrl.hostname);

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent:
      params.customUserAgent ||
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    extraHTTPHeaders: params.customHeader
      ? { [params.customHeader.key]: params.customHeader.value }
      : undefined,
  });
  await installEvaluateShim(context);

  const consoleErrors: string[] = [];
  const stepEvents: Record<number, TelemetryEvent[]> = {};
  const healLog: SelectorHealRecord[] = [];
  const mutatedSteps = params.steps.map((s) => ({ ...s }));
  let activeStepOrder = 0;

  try {
    // Runtime SSRF Guard on all navigations/redirects
    await context.route("**/*", async (route) => {
      if (route.request().isNavigationRequest()) {
        try {
          const u = normalizeAndValidateTargetUrl(route.request().url());
          await assertPublicHostnameDns(u.hostname);
        } catch {
          await route.abort("blockedbyclient");
          return;
        }
      }
      await route.continue();
    });

    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error" && consoleErrors.length < 15) {
        consoleErrors.push(msg.text().slice(0, 300));
      }
    });

    page.on("request", (req) => {
      const parsed = parseTelemetryRequest(req.url(), req.method(), req.postData());
      if (parsed.length > 0) {
        stepEvents[activeStepOrder] ??= [];
        stepEvents[activeStepOrder]!.push(...parsed);
      }
    });

    const res = await page.goto(parsedUrl.toString(), {
      waitUntil: "domcontentloaded",
      timeout: 12_000,
    });
    await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => {});

    // WAF Challenge Check
    const title = (await page.title().catch(() => "")).toLowerCase();
    const status = res?.status() ?? 200;
    const isWaf =
      res?.headers()["cf-mitigated"] === "challenge" ||
      title.includes("just a moment") ||
      ((status === 403 || status === 429) && title.includes("access denied"));

    if (isWaf) {
      return {
        status: "waf_blocked",
        waf_signature: `WAF Challenge (HTTP ${status})`,
        violations: [],
        step_events: stepEvents,
        console_errors: consoleErrors,
        selector_heal_log: [],
        updated_steps: null,
        duration_ms: Date.now() - startedAt,
      };
    }

    const allViolations: AssertionViolation[] = [];

    // Evaluate Step 0 (Pre-Consent landing) assertions if configured
    allViolations.push(
      ...evaluateBaselineAssertions(0, "pre_consent", stepEvents[0] ?? [], params.assertions)
    );

    // Execute Steps 1..N deterministically
    for (const step of mutatedSteps) {
      activeStepOrder = step.order;
      stepEvents[activeStepOrder] = [];

      // OOS check prior to click
      if (await isElementOutOfStock(page, step.primary_selector, step.natural_desc)) {
        return {
          status: "blocked_oos",
          waf_signature: null,
          violations: [],
          step_events: stepEvents,
          console_errors: consoleErrors,
          selector_heal_log: healLog,
          updated_steps: healLog.length > 0 ? mutatedSteps : null,
          duration_ms: Date.now() - startedAt,
        };
      }

      let executed = false;

      // Attempt 1: Saved primary selector ($0 LLM cost)
      try {
        await performAction(page, step, step.primary_selector);
        executed = true;
      } catch {
        // Attempt 2: Saved fallback selector ($0 LLM cost)
        try {
          await performAction(page, step, step.fallback_selector);
          executed = true;
        } catch {
          // Attempt 3: single-pass AI selector self-healing (skipped when no AI key is set)
          const prunedDom = await extractPrunedInteractiveDom(page, 12_000);
          const healed = params.llm
            ? await resolveSelectorWithGpt({
            llm: params.llm,
            naturalDesc: step.natural_desc,
            prunedDomJson: prunedDom,
            failedSelectors: {
              primary: step.primary_selector,
              fallback: step.fallback_selector,
            },
            maxRetries: 0,
              })
            : null;

          if (healed) {
            try {
              await performAction(page, step, healed.primary_selector);
              healLog.push({
                step_order: step.order,
                old_primary: step.primary_selector,
                new_primary: healed.primary_selector,
                new_fallback: healed.fallback_selector,
                healed_at: new Date().toISOString(),
              });
              step.primary_selector = healed.primary_selector;
              step.fallback_selector = healed.fallback_selector;
              executed = true;
            } catch {
              executed = false;
            }
          }
        }
      }

      if (!executed) {
        return {
          status: "error",
          waf_signature: null,
          violations: [],
          step_events: stepEvents,
          console_errors: [...consoleErrors, `JOURNEY_STEP_UNREACHABLE: step ${step.order}`],
          selector_heal_log: healLog,
          updated_steps: healLog.length > 0 ? mutatedSteps : null,
          duration_ms: Date.now() - startedAt,
        };
      }

      // Capture post-step telemetry emissions
      await page.waitForTimeout(3_500);

      allViolations.push(
        ...evaluateBaselineAssertions(
          step.order,
          "accept_all",
          stepEvents[step.order] ?? [],
          params.assertions
        )
      );
    }

    const hasCritical = allViolations.some((v) => v.severity === "critical");
    const hasWarning = allViolations.some((v) => v.severity === "warning");
    const finalStatus: AuditStatus = hasCritical ? "failed" : hasWarning ? "warning" : "passed";

    return {
      status: finalStatus,
      waf_signature: null,
      violations: allViolations,
      step_events: stepEvents,
      console_errors: consoleErrors,
      selector_heal_log: healLog,
      updated_steps: healLog.length > 0 ? mutatedSteps : null,
      duration_ms: Date.now() - startedAt,
    };
  } finally {
    await context.close().catch(() => {});
  }
}
