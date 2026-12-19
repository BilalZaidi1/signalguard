"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SuggestedAssertion } from "@signalguard/core";
import { openDomainForPlan, saveJourney } from "@/app/dashboard/actions";
import { describeSelector } from "@/lib/steps";
import { Badge, inputClass, primaryButton, secondaryButton } from "./ui";

interface CompiledStep {
  order: number;
  natural_desc: string;
  action: "click" | "fill" | "select" | "wait" | "navigate";
  primary_selector: string;
  fallback_selector: string;
  input_value: string | null;
  confidence: "high" | "medium" | "low";
}
interface CapturedEvent {
  vendor: string;
  tag_id: string;
  event_name: string;
  value: number | null;
  currency: string | null;
  event_id: string | null;
}
interface CalibrationResponse {
  status: "ok" | "step_failed" | "waf_blocked" | "error";
  compiled_steps: CompiledStep[];
  step_events: Record<string, CapturedEvent[]>;
  failed_step: { order: number; instruction: string; reason: string } | null;
  suggested_assertions: SuggestedAssertion[];
  duration_ms: number;
  /** What the built-in steps did differently or where the journey had to stop (a sign-in before checkout). */
  notes?: string[];
  error?: { message: string };
}

// Checkout steps use SignalGuard's built-in wording, which works on any platform and in any language.
const TEMPLATES: Record<string, string[]> = {
  "Checkout funnel": ["Accept the cookie banner", "Add the product to the cart", "Go to the cart", "Go to checkout"],
  "Checkout with a size": ["Accept the cookie banner", "Select the first available size", "Add the product to the cart", "Go to the cart", "Go to checkout"],
  "Lead form": ["Accept the cookie banner", "Fill the email field with qa+signalguard@example.com", "Click the Submit button"],
};

interface PlannedJourney {
  kind: "checkout" | "lead_form";
  name: string;
  start_url: string;
  steps: string[];
  confidence: "high" | "medium" | "low";
  notes: string[];
}
interface SiteScanResponse {
  status: "ok" | "waf_blocked" | "error";
  platform: string;
  cmp_detected: string | null;
  pages_visited: { kind: string; url: string; title: string }[];
  plans: PlannedJourney[];
  plan_source: "ai" | "rules";
  message: string | null;
  /** The start URL sent the browser to another host (a country store); the crawl continued there. */
  redirect?: { from: string; to: string; same_site: boolean } | null;
  /** Plans found on that other host: usable once it is added as its own domain. */
  offsite_plans?: PlannedJourney[];
  redirect_domain_id?: string | null;
  can_add_domain?: boolean;
  error?: { message: string };
}

/** Carries a plan from a scan that landed on another host to that host's journey builder. */
const HANDOFF_KEY = "sg:plan-handoff";


const SCAN_STAGES = [
  "Opening the homepage in a clean browser",
  "Detecting the store platform and cookie banner",
  "Finding a product page",
  "Reading the Add to cart and checkout buttons",
  "Looking for lead and newsletter forms",
  "Planning journeys",
];

const PLATFORM_LABEL: Record<string, string> = {
  shopify: "Shopify",
  woocommerce: "WooCommerce",
  magento: "Magento",
  bigcommerce: "BigCommerce",
  salesforce: "Salesforce Commerce Cloud",
  prestashop: "PrestaShop",
  shopware: "Shopware",
  opencart: "OpenCart",
  ecwid: "Ecwid",
  wix: "Wix",
  squarespace: "Squarespace",
  unknown: "Custom platform",
};

const PAGE_KIND_LABEL: Record<string, string> = { home: "Start", listing: "Category", product: "Product", lead: "Form", other: "Other" };

const VENDOR_LABEL: Record<string, string> = { ga4: "GA4", google_ads: "Google Ads", meta_pixel: "Meta", tiktok_pixel: "TikTok" };

export function JourneyBuilder({ domainId, hostname }: { domainId: string; hostname: string }) {
  const router = useRouter();
  const [name, setName] = useState("Checkout funnel");
  const [startUrl, setStartUrl] = useState(`https://${hostname}/`);
  const [steps, setSteps] = useState<string[]>(TEMPLATES["Checkout funnel"]!);
  const [schedule, setSchedule] = useState("daily_06");
  // Stored for later region-pinned browsing; the browser location itself isn't selectable yet.
  const region = "eu";
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CalibrationResponse | null>(null);
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState<boolean[]>([]);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSave] = useTransition();

  const [scanning, setScanning] = useState(false);
  const [scanStage, setScanStage] = useState(0);
  const [scan, setScan] = useState<SiteScanResponse | null>(null);
  const [scanError, setScanError] = useState("");
  /** Optional page to scan from (an in-stock product page) instead of the homepage. */
  const [scanFrom, setScanFrom] = useState("");
  /** The scan or calibration hit the store's bot protection: point at the allowlist settings. */
  const [scanBlocked, setScanBlocked] = useState(false);
  /** Product pages calibration already ran on, so "Try another product" moves on. */
  const [tried, setTried] = useState<string[]>([]);
  const [appliedPlan, setAppliedPlan] = useState<number | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const [moveError, setMoveError] = useState("");
  const [handoffNote, setHandoffNote] = useState("");

  // A plan carried over from a scan that landed on this host from another domain's page.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(HANDOFF_KEY);
      if (!raw) return;
      const h = JSON.parse(raw) as { hostname: string; from: string; plan: PlannedJourney };
      if (h.hostname !== hostname) return;
      sessionStorage.removeItem(HANDOFF_KEY);
      if (new URL(h.plan.start_url).hostname.toLowerCase() !== hostname) return;
      setName(h.plan.name);
      setStartUrl(h.plan.start_url);
      setSteps(h.plan.steps.slice(0, 6));
      setHandoffNote(`Planned by the scan of ${h.from}, which sent SignalGuard's browser here. Run a calibration to check the steps.`);
    } catch {
      // A malformed or stale hand-off is simply ignored.
    }
  }, [hostname]);

  async function usePlanOnLandedHost(i: number) {
    const plan = scan?.offsite_plans?.[i];
    const redirect = scan?.redirect;
    if (!plan || !redirect) return;
    setMoving(i);
    setMoveError("");
    const r = await openDomainForPlan(redirect.to);
    if (!r.ok || !r.domainId) {
      setMoveError(r.message);
      setMoving(null);
      return;
    }
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ hostname: redirect.to, from: redirect.from, plan }));
    router.push(`/dashboard/domains/${r.domainId}/journeys/new`);
  }

  async function scanSite(from?: string) {
    const startFrom = (from ?? scanFrom).trim();
    if (from !== undefined) setScanFrom(from);
    setScanning(true);
    setScan(null);
    setScanError("");
    setScanBlocked(false);
    setAppliedPlan(null);
    setScanStage(0);
    const timer = setInterval(() => setScanStage((s) => Math.min(s + 1, SCAN_STAGES.length - 1)), 4_000);
    try {
      const res = await fetch("/api/v1/journeys/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain_id: domainId, ...(startFrom ? { start_url: startFrom } : {}) }),
      });
      const data = (await res.json()) as SiteScanResponse;
      if (!res.ok) setScanError(data.error?.message ?? `Scan failed (HTTP ${res.status}).`);
      else if (data.status !== "ok") {
        setScanError(data.message ?? "The scan could not read this site.");
        setScanBlocked(data.status === "waf_blocked");
      } else setScan(data);
    } catch {
      setScanError("Network error while scanning.");
    } finally {
      clearInterval(timer);
      setScanning(false);
    }
  }

  function applyPlan(i: number, thenCalibrate = false) {
    const plan = scan?.plans[i];
    if (!plan) return;
    setName(plan.name);
    setStartUrl(plan.start_url);
    setSteps(plan.steps.slice(0, 6));
    setAppliedPlan(i);
    invalidate();
    if (thenCalibrate) void calibrate({ startUrl: plan.start_url, steps: plan.steps.slice(0, 6) });
  }

  /** Product pages the scan read, in the order it read them. */
  const productPages = [...new Set((scan?.pages_visited ?? []).filter((v) => v.kind === "product").map((v) => v.url))];
  const hasCheckoutPlan = Boolean(scan?.plans.some((p) => p.kind === "checkout"));
  const looksLikeCheckout = steps.some((s) => /cart|checkout|basket|bag|kasse|panier|carrito|carrello|winkelwagen|koszyk|varukorg|kurv/i.test(s));
  const usesBuiltinCheckout = [TEMPLATES["Checkout funnel"]!, TEMPLATES["Checkout with a size"]!].some(
    (t) => t.length === steps.length && t.every((x, i) => x === steps[i]),
  );
  const nextProduct = productPages.find((u) => u !== startUrl && !tried.includes(u)) ?? null;

  /** Fills the builder with the built-in checkout steps, which work on any platform, starting on this page. */
  function applyBuiltinCheckout(url: string, thenCalibrate = false) {
    const builtin = TEMPLATES["Checkout with a size"]!;
    setName("Checkout funnel");
    setStartUrl(url);
    setSteps(builtin);
    setAppliedPlan(null);
    invalidate();
    document.getElementById("j-url")?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (thenCalibrate) void calibrate({ startUrl: url, steps: builtin });
  }

  function tryAnotherProduct() {
    if (!nextProduct) return;
    setTried((t) => [...t, startUrl]);
    setStartUrl(nextProduct);
    void calibrate({ startUrl: nextProduct, steps });
  }

  const updateStep = (i: number, v: string) => setSteps((s) => s.map((x, j) => (j === i ? v : x)));
  const invalidate = () => {
    setResult(null);
    setSaveMsg(null);
  };

  async function calibrate(override?: { startUrl: string; steps: string[] }) {
    const useUrl = override?.startUrl ?? startUrl;
    const useSteps = override?.steps ?? steps;
    setRunning(true);
    setError("");
    invalidate();
    try {
      const res = await fetch("/api/v1/journeys/calibrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain_id: domainId, start_url: useUrl, instructions: useSteps.filter((s) => s.trim()) }),
      });
      const data = (await res.json()) as CalibrationResponse;
      if (!res.ok) {
        setError(data.error?.message ?? `Calibration failed (HTTP ${res.status}).`);
      } else {
        setResult(data);
        setEnabled(data.suggested_assertions.map(() => true));
      }
    } catch {
      setError("Network error while calibrating.");
    } finally {
      setRunning(false);
    }
  }

  function save() {
    if (!result) return;
    const assertions = result.suggested_assertions
      .filter((_, i) => enabled[i])
      .map(({ reason: _r, observed_count: _o, ...a }) => a);
    const draft = {
      domain_id: domainId,
      name,
      start_url: startUrl,
      proxy_region: region,
      schedule_preset: schedule,
      steps: result.compiled_steps.map(({ confidence: _c, ...s }) => s),
      assertions,
    };
    startSave(async () => {
      const r = await saveJourney(JSON.stringify(draft));
      setSaveMsg({ ok: r.ok, text: r.message });
      if (r.ok) router.push(`/dashboard/domains/${domainId}`);
    });
  }

  const canSave = result?.status === "ok" && enabled.some(Boolean) && !saving;

  return (
    <div className="space-y-6">
      {/* Site scan → planned journeys */}
      <section className="relative overflow-hidden rounded-[22px] bg-forest p-5 text-white sm:p-6">
        <div className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-sage/25 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <p className="text-[13px] font-medium text-white/70">Step 1 · Plan</p>
            <h2 className="mt-1 text-[22px] font-semibold tracking-[-0.01em]">Scan {hostname} and plan the journey for me</h2>
            <p className="mt-1 text-[14px] text-white/80">
              We crawl the store, find a product page and its real Add to cart and checkout buttons, then write the steps. You can edit anything before calibrating.
            </p>
          </div>
          <button
            type="button"
            onClick={() => scanSite()}
            disabled={scanning || running}
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[14px] font-semibold text-forest transition-transform hover:scale-[1.03] disabled:opacity-60"
          >
            {scanning ? "Scanning…" : scan ? "Scan again" : "Scan site & plan journey"}
          </button>
        </div>
        <div className="relative mt-4 max-w-xl">
          <label htmlFor="scan-from" className="text-[12px] font-medium text-white/70">
            Start from a product page (optional)
          </label>
          <input
            id="scan-from"
            type="url"
            inputMode="url"
            value={scanFrom}
            onChange={(e) => setScanFrom(e.target.value)}
            placeholder={`https://${hostname}/products/…`}
            disabled={scanning}
            className="mt-1 w-full rounded-full border border-white/25 bg-white/10 px-4 py-2 font-mono text-[13px] text-white placeholder:text-white/40 focus:border-white/60 focus:outline-none"
          />
          <p className="mt-1 text-[12px] text-white/60">Leave empty to start from the homepage. Paste an in-stock product URL if the scan picks the wrong product or can&apos;t find one.</p>
        </div>

        {scanning && (
          <ol className="relative mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SCAN_STAGES.map((label, i) => (
              <li key={label} className={`flex items-center gap-2.5 rounded-full px-3.5 py-2 text-[13px] transition-colors ${i < scanStage ? "bg-white/20" : i === scanStage ? "bg-white text-forest" : "bg-white/5 text-white/60"}`}>
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${i < scanStage ? "bg-sage text-forest" : i === scanStage ? "bg-forest text-white" : "bg-white/10"}`}>
                  {i < scanStage ? "✓" : i + 1}
                </span>
                {label}
                {i === scanStage && <span className="ml-auto h-2 w-2 animate-ping rounded-full bg-forest" />}
              </li>
            ))}
          </ol>
        )}

        {scanError && (
          <div role="alert" className="relative mt-4 rounded-[14px] bg-white/15 px-4 py-3 text-[14px]">
            <p>{scanError}</p>
            {scanBlocked && (
              <p className="mt-1 text-[13px] text-white/80">
                Ask the store to let SignalGuard through:{" "}
                <a href={`/dashboard/domains/${domainId}#bot-protection`} className="font-semibold text-white underline underline-offset-2">set up an allowlist header</a>
                , then scan again.
              </p>
            )}
          </div>
        )}

        {scan && (
          <div className="relative mt-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="rounded-full bg-white/15 px-3 py-1">{PLATFORM_LABEL[scan.platform] ?? scan.platform}</span>
              <span className="rounded-full bg-white/15 px-3 py-1">Cookie banner: {scan.cmp_detected ?? "none detected"}</span>
              <span className="rounded-full bg-white/15 px-3 py-1">{scan.pages_visited.length} page{scan.pages_visited.length === 1 ? "" : "s"} read</span>
              <span className="rounded-full bg-white/15 px-3 py-1">{scan.plan_source === "ai" ? "Planned by AI" : "Planned by rules"}</span>
            </div>
            {scan.redirect && <RedirectNotice scan={scan} hostname={hostname} />}
            {scan.plans.length > 0 && (
              <div className="grid gap-3 lg:grid-cols-2">
                {scan.plans.map((plan, i) => (
                  <PlanCard key={`${plan.name}-${i}`} plan={plan} highlighted={appliedPlan === i}>
                    <button type="button" onClick={() => applyPlan(i, true)} disabled={running} className={primaryButton}>Use & calibrate</button>
                    <button type="button" onClick={() => applyPlan(i)} className={secondaryButton}>{appliedPlan === i ? "Applied — edit below" : "Use this plan"}</button>
                  </PlanCard>
                ))}
              </div>
            )}
            {(scan.offsite_plans?.length ?? 0) > 0 && scan.redirect && (
              <div className="grid gap-3 lg:grid-cols-2">
                {scan.offsite_plans!.map((plan, i) => (
                  <PlanCard key={`offsite-${plan.name}-${i}`} plan={plan} highlighted={false}>
                    {scan.redirect_domain_id || scan.can_add_domain ? (
                      <button type="button" onClick={() => usePlanOnLandedHost(i)} disabled={moving !== null} className={primaryButton}>
                        {moving === i ? "Opening…" : `${scan.redirect_domain_id ? "Open" : "Add"} ${scan.redirect!.to} & use this plan`}
                      </button>
                    ) : (
                      <p className="text-[12px] text-ink-tertiary">Ask a workspace admin to add {scan.redirect!.to} as a domain, then scan it.</p>
                    )}
                  </PlanCard>
                ))}
              </div>
            )}
            {moveError && <p role="alert" className="rounded-[14px] bg-white/15 px-4 py-3 text-[14px]">{moveError}</p>}
            {(scan.message || (scan.plans.length === 0 && (scan.offsite_plans?.length ?? 0) === 0)) && (
              <p className="rounded-[14px] bg-white/15 px-4 py-3 text-[14px]">
                {scan.message ?? "No product page or form with an email field was found. Paste an in-stock product URL above and scan again, or enter the steps yourself."}
              </p>
            )}
            {!hasCheckoutPlan && productPages.length > 0 && (
              <div className="rounded-[14px] bg-white/10 px-4 py-3">
                <p className="text-[14px] font-semibold">Plan the checkout from one of these product pages</p>
                <p className="mt-0.5 text-[13px] text-white/75">
                  The scan read them but couldn&apos;t confirm an Add to cart button it can use (sold out, a set or bundle, or a button it didn&apos;t recognise). Scan again from one, or run the built-in checkout steps on it.
                </p>
                <ul className="mt-3 space-y-2">
                  {productPages.slice(0, 4).map((url) => (
                    <li key={url} className="flex flex-wrap items-center gap-2">
                      <a href={url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-[12px] underline decoration-white/30 underline-offset-2 hover:decoration-white">
                        {url.replace(/^https?:\/\//, "")}
                      </a>
                      <button type="button" onClick={() => scanSite(url)} disabled={scanning || running} className="rounded-full bg-white/15 px-3 py-1.5 text-[12px] font-semibold hover:bg-white/25 disabled:opacity-60">
                        Scan from here
                      </button>
                      <button type="button" onClick={() => applyBuiltinCheckout(url, true)} disabled={scanning || running} className="rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-forest hover:scale-[1.03] disabled:opacity-60">
                        Calibrate checkout here
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {scan.pages_visited.length > 0 && (
              <details className="rounded-[14px] bg-white/10 px-4 py-3 text-[13px]">
                <summary className="cursor-pointer font-medium">Pages the scan read ({scan.pages_visited.length})</summary>
                <ul className="mt-2 space-y-1">
                  {scan.pages_visited.map((v, i) => (
                    <li key={`${v.url}-${i}`} className="flex min-w-0 gap-2">
                      <span className="w-16 shrink-0 text-white/60">{PAGE_KIND_LABEL[v.kind] ?? v.kind}</span>
                      <a href={v.url} target="_blank" rel="noreferrer" className="truncate underline decoration-white/30 underline-offset-2 hover:decoration-white">
                        {v.title || v.url}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </section>

    <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* Left: plain-English definition */}
      <section className="space-y-5 rounded-[18px] border border-border-hairline bg-surface p-5">
        {handoffNote && <p className="rounded-[14px] bg-sage-soft px-4 py-3 text-[13px] text-forest">{handoffNote}</p>}
        <div>
          <label className="mb-1.5 block text-[13px] font-medium" htmlFor="j-name">Journey name</label>
          <input id="j-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="mb-1.5 block text-[13px] font-medium" htmlFor="j-url">Start URL</label>
          <input id="j-url" value={startUrl} onChange={(e) => { setStartUrl(e.target.value); invalidate(); }} className={`${inputClass} font-mono text-[13px]`} />
          <p className="mt-1 text-[12px] text-ink-tertiary">Usually an in-stock product page on {hostname}.</p>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-medium">Steps, in plain English</span>
            <div className="flex gap-1">
              {Object.keys(TEMPLATES).map((t) => (
                <button key={t} type="button" onClick={() => { setSteps(TEMPLATES[t]!); invalidate(); }} className="rounded-[14px] px-2 py-1 text-[12px] text-ink-secondary hover:bg-subtle">
                  {t}
                </button>
              ))}
            </div>
          </div>
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-right font-mono text-[12px] text-ink-tertiary">{i + 1}</span>
                <input aria-label={`Step ${i + 1}`} value={s} onChange={(e) => { updateStep(i, e.target.value); invalidate(); }} className={inputClass} />
                <button type="button" aria-label={`Remove step ${i + 1}`} onClick={() => { setSteps((x) => x.filter((_, j) => j !== i)); invalidate(); }} className="px-1 text-[16px] text-ink-tertiary hover:text-status-critical">×</button>
              </li>
            ))}
          </ol>
          {steps.length < 6 && (
            <button type="button" onClick={() => { setSteps((x) => [...x, ""]); invalidate(); }} className="mt-2 text-[13px] font-medium text-ink-secondary hover:text-ink-primary">
              + Add step
            </button>
          )}
          <p className="mt-2 text-[12px] text-ink-tertiary">Start with the cookie-banner click so later steps run with consent. Journeys stop before payment.</p>
        </div>

        <div>
          <label className="mb-1.5 block text-[13px] font-medium" htmlFor="j-sched">Schedule (UTC)</label>
          <select id="j-sched" value={schedule} onChange={(e) => setSchedule(e.target.value)} className={inputClass}>
            <option value="daily_06">Daily, 06:00</option>
            <option value="every_12h">Every 12 hours</option>
            <option value="every_6h">Every 6 hours</option>
          </select>
        </div>

        <button type="button" onClick={() => calibrate()} disabled={running || steps.filter((s) => s.trim()).length === 0} className={`${primaryButton} w-full`}>
          {running ? "Running in a real browser… (about 30 seconds)" : result ? "Re-run calibration" : "Run calibration"}
        </button>
        {error && <p role="alert" className="text-[13px] text-status-critical">{error}</p>}
      </section>

      {/* Right: calibration canvas */}
      <section className="space-y-4">
        {!result && !running && (
          <div className="rounded-[18px] border border-dashed border-border-strong bg-surface px-6 py-16 text-center">
            <p className="text-[15px] font-semibold">Calibration canvas</p>
            <p className="mx-auto mt-2 max-w-md text-[13px] text-ink-secondary">
              We open {hostname} in a clean browser, turn each step into a precise click, and record every pixel and analytics hit. You then choose which of them must keep firing.
            </p>
          </div>
        )}
        {running && (
          <div className="rounded-[18px] border border-border-hairline bg-surface px-6 py-16 text-center text-[13px] text-ink-secondary">
            Launching browser · compiling steps · recording tracking hits…
          </div>
        )}

        {result && (
          <>
            {result.status !== "ok" && result.failed_step && (
              <div role="alert" className="rounded-[18px] border border-red-200 bg-status-critical-bg px-5 py-4 text-[13px] text-status-critical">
                <p className="font-semibold">
                  {result.status === "waf_blocked" ? "Blocked by a bot challenge" : `Step ${result.failed_step.order} failed: “${result.failed_step.instruction}”`}
                </p>
                <p className="mt-1">
                  {result.failed_step.reason} {result.status === "waf_blocked" ? "" : "Edit the step wording and re-run, or:"}
                </p>
                {result.status === "waf_blocked" ? (
                  <p className="mt-2">
                    <a href={`/dashboard/domains/${domainId}#bot-protection`} className="font-semibold underline underline-offset-2">Set up an allowlist header</a>{" "}
                    so the store&apos;s firewall lets SignalGuard through, then re-run.
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {looksLikeCheckout && nextProduct && (
                      <button type="button" onClick={tryAnotherProduct} disabled={running} className="rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-ink-primary shadow-sm hover:bg-subtle disabled:opacity-60">
                        Try another product
                      </button>
                    )}
                    {looksLikeCheckout && !usesBuiltinCheckout && (
                      <button type="button" onClick={() => applyBuiltinCheckout(startUrl, true)} disabled={running} className="rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-ink-primary shadow-sm hover:bg-subtle disabled:opacity-60">
                        Use the built-in checkout steps
                      </button>
                    )}
                    {looksLikeCheckout && !scan && (
                      <button type="button" onClick={() => { window.scrollTo({ top: 0, behavior: "smooth" }); void scanSite(); }} disabled={running || scanning} className="rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-ink-primary shadow-sm hover:bg-subtle disabled:opacity-60">
                        Scan the site for another product
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {result.notes && result.notes.length > 0 && (
              <div role="status" className="rounded-[18px] border border-border-hairline bg-subtle px-5 py-4 text-[13px] text-ink-secondary">
                <p className="font-semibold text-ink-primary">Good to know</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {result.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="rounded-[18px] border border-border-hairline bg-surface">
              <h2 className="border-b border-border-hairline px-5 py-3 text-[13px] font-semibold">
                Steps and tracking captured <span className="font-normal text-ink-tertiary">· {(result.duration_ms / 1000).toFixed(1)}s</span>
              </h2>
              <ol className="divide-y divide-border-hairline">
                {[0, ...result.compiled_steps.map((s) => s.order)].map((order) => {
                  const step = result.compiled_steps.find((s) => s.order === order);
                  const events = result.step_events[String(order)] ?? [];
                  return (
                    <li key={order} className="px-5 py-3">
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        <span className="font-mono text-ink-tertiary">{order}</span>
                        <span className="font-medium">{step ? step.natural_desc : "Page load, before any consent"}</span>
                        {step && <Badge value={step.confidence} tone={step.confidence === "low" ? "warning" : "muted"} />}
                      </div>
                      {step && (
                        <p className="mt-1 truncate font-mono text-[12px] text-ink-tertiary">
                          {step.action} {step.action === "navigate" ? step.input_value : describeSelector(step.primary_selector)}
                          {step.action === "fill" && step.input_value ? ` ← "${step.input_value}"` : ""}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {events.length === 0 ? (
                          <span className={`text-[12px] ${order === 0 ? "text-status-healthy" : "text-ink-tertiary"}`}>
                            {order === 0 ? "No tracking before consent ✓" : "No tracking hits"}
                          </span>
                        ) : (
                          events.map((e, i) => (
                            <span key={i} className={`rounded-[14px] border px-2 py-0.5 font-mono text-[11px] ${order === 0 ? "border-red-200 bg-status-critical-bg text-status-critical" : "border-border-hairline bg-subtle text-ink-primary"}`}>
                              {VENDOR_LABEL[e.vendor] ?? e.vendor} · {e.event_name}
                              {e.value != null ? ` · ${e.value}` : ""}{e.currency ? ` ${e.currency}` : ""}{e.event_id ? " · eid" : ""}
                            </span>
                          ))
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            {result.status === "ok" && (
              <div className="rounded-[18px] border border-border-hairline bg-surface">
                <h2 className="border-b border-border-hairline px-5 py-3 text-[13px] font-semibold">Checks to run on every scheduled run</h2>
                <ul className="divide-y divide-border-hairline">
                  {result.suggested_assertions.map((a, i) => (
                    <li key={i} className="flex items-start gap-3 px-5 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Check ${i + 1}`}
                        checked={enabled[i] ?? false}
                        onChange={(e) => setEnabled((x) => x.map((v, j) => (j === i ? e.target.checked : v)))}
                        className="mt-1"
                      />
                      <div className="min-w-0 text-[13px]">
                        <p className="font-medium">
                          {a.forbidden ? "Must NOT fire before consent: " : `Step ${a.step_order} must fire: `}
                          {VENDOR_LABEL[a.vendor] ?? a.vendor} {a.event_name}
                          {a.tag_id !== "*" && <span className="font-mono font-normal text-ink-tertiary"> ({a.tag_id})</span>}
                        </p>
                        {a.required_params.length > 0 && (
                          <p className="text-[12px] text-ink-secondary">Required: {a.required_params.map((p) => p.key).join(", ")}</p>
                        )}
                        <p className={`text-[12px] ${a.forbidden && a.observed_count > 0 ? "text-status-critical" : "text-ink-tertiary"}`}>{a.reason}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center gap-3 border-t border-border-hairline px-5 py-4">
                  <button type="button" onClick={save} disabled={!canSave} className={primaryButton}>
                    {saving ? "Saving…" : "Save journey & start monitoring"}
                  </button>
                  <button type="button" onClick={() => calibrate()} disabled={running} className={secondaryButton}>Re-run</button>
                  {saveMsg && <p className={`text-[13px] ${saveMsg.ok ? "text-status-healthy" : "text-status-critical"}`}>{saveMsg.text}</p>}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
    </div>
  );
}

function PlanCard({ plan, highlighted, children }: { plan: PlannedJourney; highlighted: boolean; children: React.ReactNode }) {
  return (
    <article className={`flex flex-col rounded-[18px] bg-surface p-4 text-ink-primary ${highlighted ? "ring-4 ring-mustard" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[16px] font-semibold">{plan.name}</p>
          <p className="mt-0.5 truncate font-mono text-[12px] text-ink-tertiary">{plan.start_url.replace(/^https?:\/\//, "")}</p>
        </div>
        <Badge value={`${plan.confidence} confidence`} tone={plan.confidence === "high" ? "passed" : plan.confidence === "medium" ? "warning" : "critical"} />
      </div>
      <ol className="mt-3 space-y-1.5">
        {plan.steps.map((st, k) => (
          <li key={k} className="flex gap-2.5 text-[13px]">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage-soft text-[11px] font-semibold text-forest">{k + 1}</span>
            {st}
          </li>
        ))}
      </ol>
      {plan.notes.length > 0 && (
        <ul className="mt-3 space-y-1 text-[12px] text-ink-tertiary">
          {plan.notes.map((n) => <li key={n}>· {n}</li>)}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2 pt-1">{children}</div>
    </article>
  );
}

/** Explains a scan that landed on another host, and what the user can do about it. */
function RedirectNotice({ scan, hostname }: { scan: SiteScanResponse; hostname: string }) {
  const r = scan.redirect!;
  const base = hostname.replace(/^www\./, "");
  const outside = !(r.to === hostname || r.to === base || r.to.endsWith(`.${base}`));
  return (
    <div className="rounded-[14px] bg-white/15 px-4 py-3 text-[14px]">
      <p className="font-semibold">
        {r.from} sent SignalGuard&apos;s browser to {r.to}.
      </p>
      {!outside ? (
        <p className="mt-1 text-white/85">The journeys below run on {r.to}, which is part of {hostname}.</p>
      ) : r.same_site ? (
        <p className="mt-1 text-white/85">
          This usually means the store picks a country site by visitor location. SignalGuard&apos;s browsers can&apos;t choose a country yet, so runs on {r.from} would land on {r.to} too.
          {(scan.offsite_plans?.length ?? 0) > 0 ? ` To monitor ${r.to}, add it as its own domain with a plan below.` : ""} To monitor {r.from} itself, its developers can exempt SignalGuard
          from the redirect using the allowlist header under Bot protection on this domain&apos;s page.
        </p>
      ) : (
        <p className="mt-1 text-white/85">
          That&apos;s a different site, so journeys for it can&apos;t run under {r.from}.
          {(scan.offsite_plans?.length ?? 0) > 0 ? ` To monitor ${r.to}, add it as its own domain with a plan below.` : ""}
        </p>
      )}
    </div>
  );
}
