// Journey planning benchmark: runs the real scanning engine in a local browser against a list of
// public stores. For each store it scans the site, takes the suggested checkout plan and calibrates
// it up to the first checkout page (never further). A lead-form plan is only filled in, never
// submitted, so no third-party form is sent.
//
//   pnpm tsx scripts/journey-bench.ts                 # every store in scripts/journey-bench-stores.json
//   pnpm tsx scripts/journey-bench.ts --only khaadi,allbirds --concurrency 2
//   LLM_PROVIDER=groq LLM_API_KEY=... pnpm tsx scripts/journey-bench.ts --ai
//
// Results go to bench-results/<timestamp>.json (git-ignored) and a summary is printed.

import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { scanSiteForJourneys, type SiteScanResult } from "../workers/auditor/src/engine/site-scanner.ts";
import { calibrateJourney, defaultCalibrationDeps, type CalibrationResult } from "../workers/auditor/src/engine/calibrator.ts";
import { normalizeAndValidateTargetUrl } from "../packages/core/src/security/ssrf.ts";
import { resolveLlmConfig } from "../packages/core/src/llm.ts";

interface Store {
  url: string;
  platform: string;
  region: string;
}

interface StoreResult {
  url: string;
  expected_platform: string;
  region: string;
  scan: {
    status: SiteScanResult["status"] | "timeout" | "crash";
    platform: string;
    cmp: string | null;
    redirect: string | null;
    product_url: string | null;
    plans: { kind: string; steps: string[] }[];
    message: string | null;
    ms: number;
  };
  calibration: {
    kind: "checkout" | "lead_form";
    status: CalibrationResult["status"] | "timeout" | "crash" | "skipped";
    failed_step: CalibrationResult["failed_step"];
    final_url: string | null;
    reached_checkout: boolean;
    selectors: string[];
    events: Record<string, string[]>;
    ms: number;
  } | null;
}

/** The first checkout page in most languages and platforms. */
const CHECKOUT_URL =
  /check-?outs?\b|\/kasse|[/-](til|till|zur|naar)-kass(en|an|a|e)\b|\/commande|\/pedido|\/cassa|afrekenen|\/bestellen|zamowienie|kassa|\/onepage|\/order(s)?\/|\/payment|\/secure|cart\/checkout|\/checkout|COCustomer|COShipping|COPlaceOrder|\/(de|en|fr)?\/?login\?.*checkout/i;

function arg(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return null;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : "true";
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | "timeout"> {
  return Promise.race([p, new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms))]);
}

async function benchStore(store: Store, llm: ReturnType<typeof resolveLlmConfig>, scanOnly: boolean): Promise<StoreResult> {
  // Use the machine's pre-installed Chromium when the repo's Playwright expects another build.
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const assertTarget = async (url: string) => normalizeAndValidateTargetUrl(url);
  const out: StoreResult = {
    url: store.url,
    expected_platform: store.platform,
    region: store.region,
    scan: { status: "crash", platform: "unknown", cmp: null, redirect: null, product_url: null, plans: [], message: null, ms: 0 },
    calibration: null,
  };
  try {
    const t0 = Date.now();
    const scan = await withTimeout(scanSiteForJourneys(browser, { startUrl: store.url, llm }, { assertTarget }), 100_000).catch((e: unknown) => e);
    out.scan.ms = Date.now() - t0;
    if (scan === "timeout") {
      out.scan.status = "timeout";
      return out;
    }
    if (scan instanceof Error || !scan || typeof scan !== "object") {
      out.scan.message = scan instanceof Error ? scan.message.split("\n")[0]! : String(scan);
      return out;
    }
    const s = scan as SiteScanResult;
    out.scan = {
      status: s.status,
      platform: s.platform,
      cmp: s.cmp_detected,
      redirect: s.redirect ? `${s.redirect.from} → ${s.redirect.to}` : null,
      product_url: s.pages_visited.find((p) => p.kind === "product")?.url ?? null,
      plans: s.plans.map((p) => ({ kind: p.kind, steps: p.steps })),
      message: s.message,
      ms: out.scan.ms,
    };
    if (scanOnly) return out;

    const checkout = s.plans.find((p) => p.kind === "checkout");
    const lead = s.plans.find((p) => p.kind === "lead_form");
    const plan = checkout ?? lead;
    if (!plan) return out;
    // Lead forms are filled in but never submitted.
    let steps = plan.steps;
    if (plan.kind === "lead_form") {
      const lastFill = steps.map((x) => /^\s*(fill|type|enter)\b/i.test(x)).lastIndexOf(true);
      steps = lastFill >= 0 ? steps.slice(0, lastFill + 1) : steps;
    }
    const t1 = Date.now();
    const cal = await withTimeout(
      calibrateJourney(browser, { startUrl: plan.start_url, instructions: steps, llm }, { ...defaultCalibrationDeps(llm), assertTarget }),
      150_000
    ).catch((e: unknown) => e);
    const ms = Date.now() - t1;
    if (cal === "timeout" || cal instanceof Error || !cal || typeof cal !== "object") {
      out.calibration = {
        kind: plan.kind,
        status: cal === "timeout" ? "timeout" : "crash",
        failed_step: cal instanceof Error ? { order: 0, instruction: "", reason: cal.message.split("\n")[0]! } : null,
        final_url: null,
        reached_checkout: false,
        selectors: [],
        events: {},
        ms,
      };
      return out;
    }
    const c = cal as CalibrationResult;
    out.calibration = {
      kind: plan.kind,
      status: c.status,
      failed_step: c.failed_step,
      final_url: c.final_url,
      reached_checkout: plan.kind === "checkout" && c.status === "ok" && CHECKOUT_URL.test(c.final_url ?? ""),
      selectors: c.compiled_steps.map((x) => `${x.order}:${x.action} ${x.primary_selector}`),
      events: Object.fromEntries(
        Object.entries(c.step_events).map(([k, evs]) => [k, [...new Set(evs.map((e) => `${e.vendor}/${e.event_name}`))]])
      ),
      ms,
    };
    return out;
  } finally {
    await browser.close().catch(() => {});
  }
}

function summarize(results: StoreResult[]): string {
  const lines: string[] = [];
  const n = results.length;
  const scanned = results.filter((r) => r.scan.status === "ok").length;
  const withProduct = results.filter((r) => r.scan.plans.some((p) => p.kind === "checkout")).length;
  const withPlan = results.filter((r) => r.scan.plans.length > 0).length;
  const calOk = results.filter((r) => r.calibration?.status === "ok").length;
  const reached = results.filter((r) => r.calibration?.reached_checkout).length;
  lines.push(`Stores: ${n}  scanned: ${scanned}  any plan: ${withPlan}  checkout plan: ${withProduct}  calibration ok: ${calOk}  reached checkout: ${reached}`);
  lines.push("");
  for (const r of results) {
    const host = new URL(r.url).hostname.replace(/^www\./, "");
    const c = r.calibration;
    const calib = !c
      ? "-"
      : c.status === "ok"
        ? c.kind === "checkout"
          ? c.reached_checkout
            ? "CHECKOUT ✓"
            : `ok, ended at ${c.final_url?.slice(0, 70)}`
          : "lead fill ✓"
        : `${c.status} at step ${c.failed_step?.order}: ${c.failed_step?.instruction} — ${c.failed_step?.reason?.slice(0, 140)}`;
    lines.push(
      `${host.padEnd(34)} ${r.expected_platform.padEnd(20)} scan=${r.scan.status}/${r.scan.platform} ${r.scan.plans.map((p) => p.kind).join("+") || "no-plan"} | ${calib}${
        r.scan.plans.length === 0 && r.scan.message ? ` | ${r.scan.message.slice(0, 120)}` : ""
      }`
    );
  }
  return lines.join("\n");
}

async function main() {
  const file = arg("stores") ?? path.join(import.meta.dirname, "journey-bench-stores.json");
  let stores = JSON.parse(await fs.readFile(file, "utf8")) as Store[];
  const only = arg("only");
  if (only && only !== "true") {
    const keys = only.split(",").map((k) => k.trim().toLowerCase());
    stores = stores.filter((s) => keys.some((k) => s.url.toLowerCase().includes(k)));
  }
  const concurrency = Number(arg("concurrency") ?? 4) || 4;
  const llm = arg("ai") ? resolveLlmConfig(process.env as Record<string, string | undefined>) : null;
  const scanOnly = Boolean(arg("scan-only"));
  console.log(`Benchmarking ${stores.length} stores, concurrency ${concurrency}, ${llm ? `AI: ${llm.provider}` : "rules only"}${scanOnly ? ", scan only" : ""}`);

  const results: StoreResult[] = new Array(stores.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, stores.length) }, async () => {
      while (next < stores.length) {
        const i = next++;
        const store = stores[i]!;
        const r = await benchStore(store, llm, scanOnly).catch((e: unknown) => ({
          url: store.url,
          expected_platform: store.platform,
          region: store.region,
          scan: { status: "crash" as const, platform: "unknown", cmp: null, redirect: null, product_url: null, plans: [], message: String(e), ms: 0 },
          calibration: null,
        }));
        results[i] = r;
        const c = r.calibration;
        console.log(
          `[${i + 1}/${stores.length}] ${new URL(store.url).hostname}: scan ${r.scan.status} (${r.scan.plans.map((p) => p.kind).join("+") || "no plan"})${
            c ? `, ${c.kind} ${c.status}${c.reached_checkout ? " → checkout" : ""}${c.failed_step ? ` (step ${c.failed_step.order}: ${c.failed_step.reason.slice(0, 90)})` : ""}` : ""
          }`
        );
      }
    })
  );

  const outDir = arg("out") ?? path.join(process.cwd(), "bench-results");
  await fs.mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await fs.writeFile(outFile, JSON.stringify(results, null, 1));
  console.log(`\n${summarize(results)}\n\nSaved ${outFile}`);
  // A pending request timer from a store can keep Node alive for minutes after the last store.
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
