import {
  BUILTIN_ADD_TO_CART,
  BUILTIN_FIRST_AVAILABLE_OPTION,
  DEFAULT_BROWSER_USER_AGENT,
  isBuiltinSelector,
  resolveSelectorByRules,
  type RuleDomNode,
} from "@signalguard/core";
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
import { OptionsSoldOutError, detectOptionPicker } from "./option-picker.ts";
import { BuiltinStepError, findAddToCart, runBuiltinStep } from "./commerce-steps.ts";
import { detectBotWall } from "./bot-wall.ts";
import { dismissInterstitials, isClickIntercepted } from "./interstitials.ts";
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
  if (selector === BUILTIN_FIRST_AVAILABLE_OPTION) {
    // Every size (or colour…) sold out: the product, not the tracking, is the problem.
    const picker = await detectOptionPicker(page).catch(() => null);
    return Boolean(picker?.found && picker.total > 0 && picker.available === 0);
  }
  if (selector === BUILTIN_ADD_TO_CART) {
    const add = await findAddToCart(page).catch(() => null);
    return Boolean(add?.found && add.soldOut);
  }
  if (isBuiltinSelector(selector)) return false;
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

  // Built-in steps (cookie banner, size, add to cart, cart, checkout) find their element afresh on every run.
  if (isBuiltinSelector(selector)) {
    await runBuiltinStep(page, selector);
    return;
  }

  // The first visible match: stores often keep hidden copies (mobile menus, sticky bars) earlier in the page.
  const loc = page.locator(selector).filter({ visible: true }).first();
  await loc.waitFor({ state: "visible", timeout: 6_000 });
  if (step.action === "click") {
    // Clear anything drawn over the element (a cart drawer, a chat bubble, a late popup) before
    // clicking, rather than waiting out a click that can never land.
    await loc.scrollIntoViewIfNeeded({ timeout: 3_000 }).catch(() => {});
    await dismissInterstitials(page, loc);
  }

  const act = async () => {
    if (step.action === "click") {
      await loc.click({ timeout: 6_000 });
    } else if (step.action === "fill") {
      await loc.fill(step.input_value ?? "", { timeout: 6_000 });
    } else if (step.action === "select") {
      await loc.selectOption(step.input_value ?? "", { timeout: 6_000 });
    }
  };
  try {
    await act();
  } catch (err) {
    // A popup that opened mid-journey can cover the element: close it and try once more.
    if (!isClickIntercepted(err) || !(await dismissInterstitials(page, loc))) throw err;
    await act();
  }
}

/** Turns Playwright's call log into a reason a store owner can act on. */
export function explainActionError(err: unknown): string {
  if (err instanceof BuiltinStepError || err instanceof OptionsSoldOutError) return err.message;
  const msg = err instanceof Error ? err.message : String(err);
  if (/intercepts pointer events/i.test(msg)) {
    return "Something on the page, such as a popup or overlay, covered the element and SignalGuard couldn't close it.";
  }
  if (/element is not enabled|element is disabled/i.test(msg)) {
    return "The element stayed disabled. A required choice, such as a size, may not be selected yet.";
  }
  if (/not attached to the dom|element is detached|was detached/i.test(msg)) {
    return "The page replaced the element while SignalGuard was clicking it.";
  }
  if (/locator resolved to|element is not visible/i.test(msg) && /to be visible|not visible/i.test(msg)) {
    return "The element is on the page but stayed hidden.";
  }
  if (/waiting for locator|to be visible/i.test(msg)) {
    return "No visible element on the page matches this step.";
  }
  return msg.split("\n")[0]!.slice(0, 200) || "unknown error";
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
      DEFAULT_BROWSER_USER_AGENT,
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

    // Bot walls (Cloudflare, DataDome, HUMAN, Imperva, Akamai…) and store password pages.
    const wall = await detectBotWall(page, res);
    if (wall) {
      return {
        status: "waf_blocked",
        waf_signature: wall.signature,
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
      // Newsletter and discount popups sit over the page; cookie banners are left for the journey.
      await dismissInterstitials(page);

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
      let lastError: unknown = null;

      if (isBuiltinSelector(step.primary_selector)) {
        // Built-in steps run once and are never "healed": they re-detect the page themselves.
        try {
          await performAction(page, step, step.primary_selector);
          executed = true;
        } catch (err) {
          if (err instanceof OptionsSoldOutError) {
            return {
              status: "blocked_oos",
              waf_signature: null,
              violations: [],
              step_events: stepEvents,
              console_errors: [...consoleErrors, `JOURNEY_STEP_OOS: step ${step.order}: ${err.message}`],
              selector_heal_log: healLog,
              updated_steps: healLog.length > 0 ? mutatedSteps : null,
              duration_ms: Date.now() - startedAt,
            };
          }
          lastError = err;
        }
      } else
      // Attempt 1: Saved primary selector ($0 LLM cost)
      try {
        await performAction(page, step, step.primary_selector);
        executed = true;
      } catch {
        // Attempt 2: Saved fallback selector ($0 LLM cost)
        try {
          await performAction(page, step, step.fallback_selector);
          executed = true;
        } catch (err) {
          lastError = err;
          // Attempt 3: single-pass selector self-healing, by the AI model when a key is set and
          // otherwise by matching the step's words. Built-in steps re-detect the page on every run already.
          const prunedDom = await extractPrunedInteractiveDom(page, 8_000, step.natural_desc);
          const aiHealed = params.llm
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
          // Without an answer from the model, the element whose own words match the step.
          let ruled: ReturnType<typeof resolveSelectorByRules> = null;
          if (!aiHealed) {
            try {
              ruled = resolveSelectorByRules(step.natural_desc, JSON.parse(prunedDom) as RuleDomNode[]);
            } catch {
              ruled = null;
            }
          }
          const healed =
            aiHealed ??
            (ruled && ruled.action === step.action && ruled.primary_selector !== step.primary_selector && ruled.primary_selector !== step.fallback_selector
              ? ruled
              : null);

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
            } catch (err) {
              lastError = err;
              executed = false;
            }
          }
        }
      }

      if (!executed) {
        // A bot check that appeared mid-journey (Cloudflare on the cart page, say) is the real cause.
        const midWall = await detectBotWall(page, null).catch(() => null);
        if (midWall) {
          return {
            status: "waf_blocked",
            waf_signature: midWall.signature,
            violations: [],
            step_events: stepEvents,
            console_errors: [...consoleErrors, `JOURNEY_STEP_BLOCKED: step ${step.order}: ${midWall.signature}`],
            selector_heal_log: healLog,
            updated_steps: healLog.length > 0 ? mutatedSteps : null,
            duration_ms: Date.now() - startedAt,
          };
        }
        return {
          status: "error",
          waf_signature: null,
          violations: [],
          step_events: stepEvents,
          console_errors: [
            ...consoleErrors,
            `JOURNEY_STEP_UNREACHABLE: step ${step.order}${lastError ? `: ${explainActionError(lastError)}` : ""}`,
          ],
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
