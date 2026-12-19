import {
  BUILTIN_FIRST_AVAILABLE_OPTION,
  DEFAULT_BROWSER_USER_AGENT,
  builtinStepFor,
  resolveSelectorByRules,
  type RuleDomNode,
} from "@signalguard/core";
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
import { explainActionError, performAction, type JourneyStep } from "./journey-runner.ts";
import { OptionsSoldOutError } from "./option-picker.ts";
import { dismissInterstitials } from "./interstitials.ts";
import { BuiltinStepError, takeStepNotes } from "./commerce-steps.ts";
import { detectBotWall, explainBotWall } from "./bot-wall.ts";

export const MAX_CALIBRATION_STEPS = 6;
/** Pruned DOM sent to the selector model. Step-relevant elements come first, so 8k is plenty and stays inside free-tier token limits. */
export const SELECTOR_DOM_CHARS = 8_000;

/** The rule-based pick for a step, from the same pruned DOM the model saw. */
export function ruleSelectorFor(instruction: string, prunedDomJson: string): CompiledSelector | null {
  try {
    return resolveSelectorByRules(instruction, JSON.parse(prunedDomJson) as RuleDomNode[]);
  } catch {
    return null;
  }
}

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
  /** What the page looked like when a step couldn't be resolved, for support and debugging. */
  diagnostics?: StepDiagnostics;
  /** Things the built-in steps did differently or where the journey had to stop (a sign-in before checkout). */
  notes?: string[];
}

export interface StepDiagnostics {
  dom_nodes: number;
  dom_preview: string[];
  model: "answered" | "no_answer" | "not_configured";
  open_dialogs: string[];
}

async function openDialogs(page: import("playwright").Page): Promise<string[]> {
  return page
    .evaluate(() =>
      Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], dialog[open], .modal.show'))
        .filter((d) => {
          const r = d.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(d).visibility !== "hidden";
        })
        .slice(0, 4)
        .map((d) => `${d.tagName.toLowerCase()}${d.id ? `#${d.id}` : ""}: ${((d as HTMLElement).innerText || "").replace(/\s+/g, " ").trim().slice(0, 90)}`)
    )
    .catch(() => []);
}

function domPreview(prunedDomJson: string): { count: number; preview: string[] } {
  try {
    const nodes = JSON.parse(prunedDomJson) as { tag: string; text?: string; ariaLabel?: string; href?: string; cssPath: string }[];
    return {
      count: nodes.length,
      preview: nodes.slice(0, 8).map((n) => `${n.tag} "${(n.text || n.ariaLabel || "").slice(0, 30)}"${n.href ? ` ${n.href}` : ""} → ${n.cssPath.slice(0, 60)}`),
    };
  } catch {
    return { count: 0, preview: [] };
  }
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

  let diagnostics: StepDiagnostics | undefined;
  const notes: string[] = [];
  const done = (status: CalibrationResult["status"], failed: CalibrationResult["failed_step"], finalUrl: string | null): CalibrationResult => ({
    status,
    compiled_steps: compiled,
    step_events: stepEvents,
    failed_step: failed,
    final_url: finalUrl,
    duration_ms: Date.now() - startedAt,
    ...(diagnostics ? { diagnostics } : {}),
    ...(notes.length ? { notes } : {}),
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
      DEFAULT_BROWSER_USER_AGENT,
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
    const wall = await detectBotWall(page, res);
    if (wall) {
      return done("waf_blocked", { order: 0, instruction: "Open start URL", reason: explainBotWall(wall) }, page.url());
    }

    /** A failed step, or a bot check that appeared mid-journey (Cloudflare on the cart page, say), which explains it better. */
    const failStep = async (order: number, instruction: string, reason: string) => {
      const wall = await detectBotWall(page, null).catch(() => null);
      if (wall) return done("waf_blocked", { order, instruction, reason: explainBotWall(wall) }, page.url());
      return done("step_failed", { order, instruction, reason }, page.url());
    };

    for (let i = 0; i < instructions.length; i++) {
      const order = i + 1;
      const instruction = instructions[i]!;
      active = order;
      stepEvents[order] = [];
      // Close newsletter and discount popups first, so they neither hide the element nor swallow the click.
      await dismissInterstitials(page);

      // Cookie banner, size, add to cart, cart and checkout steps are SignalGuard's own: they find
      // their element afresh on every run, on any platform and in any language.
      const builtinSelector = builtinStepFor(instruction);
      const builtin = builtinSelector !== null;
      let dom = builtin ? "[]" : await extractPrunedInteractiveDom(page, SELECTOR_DOM_CHARS, instruction);
      // The model first; when it is unavailable or finds nothing, the element whose own words match the step.
      let ruled = builtin ? null : ruleSelectorFor(instruction, dom);
      let modelPick = builtin ? null : await deps.resolveSelector(instruction, dom);
      if (!builtin && !modelPick && !ruled) {
        // The page may still be updating (a mini-cart re-rendering after Add to bag): look once more.
        await page.waitForTimeout(2_000);
        dom = await extractPrunedInteractiveDom(page, SELECTOR_DOM_CHARS, instruction);
        ruled = ruleSelectorFor(instruction, dom);
        modelPick = ruled ? null : await deps.resolveSelector(instruction, dom);
      }
      const sel: CompiledSelector | null = builtin
        ? { action: "click", primary_selector: builtinSelector, fallback_selector: builtinSelector, input_value: null, confidence: "high" }
        : modelPick ?? ruled;
      const diagnose = async () => {
        const { count, preview } = domPreview(dom);
        diagnostics = {
          dom_nodes: count,
          dom_preview: preview,
          model: input.llm ? (modelPick ? "answered" : "no_answer") : "not_configured",
          open_dialogs: await openDialogs(page),
        };
      };
      if (!sel) {
        await diagnose();
        return await failStep(order, instruction, "Could not find a matching element on the page.");
      }
      const step: JourneyStep = {
        order,
        natural_desc: instruction,
        action: sel.action,
        primary_selector: sel.primary_selector,
        fallback_selector: sel.fallback_selector,
        input_value: sel.input_value,
      };
      if (builtin) {
        try {
          await performAction(page, step, step.primary_selector);
          for (const n of takeStepNotes(page)) if (!notes.includes(n)) notes.push(n);
        } catch (err) {
          const reason =
            err instanceof OptionsSoldOutError
              ? `${err.message} Use an in-stock product as the start URL.`
              : builtinSelector === BUILTIN_FIRST_AVAILABLE_OPTION && !(err instanceof BuiltinStepError)
                ? "No size or option picker was found on this page. Remove this step if the product has no options."
                : explainActionError(err);
          // Show what the page offered, to help fix the start URL or the step.
          dom = await extractPrunedInteractiveDom(page, SELECTOR_DOM_CHARS, instruction).catch(() => "[]");
          await diagnose();
          compiled.push({ ...step, confidence: sel.confidence });
          return await failStep(order, instruction, reason);
        }
      } else try {
        await performAction(page, step, step.primary_selector);
      } catch {
        try {
          await performAction(page, step, step.fallback_selector);
        } catch (err) {
          // The model's pick didn't work: try the rule-based pick before giving up.
          const alt = ruled && ruled.primary_selector !== step.primary_selector && ruled.primary_selector !== step.fallback_selector ? ruled : null;
          const altStep: JourneyStep | null = alt
            ? { ...step, action: alt.action, primary_selector: alt.primary_selector, fallback_selector: alt.fallback_selector, input_value: alt.input_value }
            : null;
          const altWorked = altStep ? await performAction(page, altStep, altStep.primary_selector).then(() => true, () => false) : false;
          if (!altStep || !altWorked) {
            await diagnose();
            compiled.push({ ...step, confidence: sel.confidence });
            return await failStep(order, instruction, `The ${sel.action} on ${sel.primary_selector} failed. ${explainActionError(err)}`);
          }
          Object.assign(step, altStep);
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
