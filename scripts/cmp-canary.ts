/**
 * Weekly CMP selector canary.
 *
 * Opens each CMP vendor's own website (which runs that vendor's banner) and checks that the
 * registry's container, Accept and Reject selectors still match. A banner that never appears
 * (geo-targeting, A/B tests) is reported as SKIPPED, not a failure. Only real selector drift
 * (banner visible but a registered button missing) fails the run.
 *
 *   pnpm canary:cmp
 */
import { chromium, type Browser, type Page } from "playwright";
import { TOP_25_CMP_REGISTRY, type CmpDefinition } from "../workers/auditor/src/cmp/registry.ts";

const REFERENCE_PAGES: Record<string, string> = {
  Cookiebot: "https://www.cookiebot.com/en/",
  OneTrust: "https://www.onetrust.com/",
  Usercentrics: "https://usercentrics.com/",
  CookieYes: "https://www.cookieyes.com/",
  Complianz: "https://complianz.io/",
  Didomi: "https://www.didomi.io/",
  Iubenda: "https://www.iubenda.com/en/",
  CookieHub: "https://www.cookiehub.com/",
  Termly: "https://termly.io/",
  Osano: "https://www.osano.com/",
  CookieFirst: "https://cookiefirst.com/",
  CookieScript: "https://cookie-script.com/",
};

type Outcome = "PASS" | "DRIFT" | "SKIPPED" | "ERROR";

async function anyVisible(page: Page, cmp: CmpDefinition, selectors: string[]): Promise<boolean> {
  const scope = cmp.iframeSelector ? page.frameLocator(cmp.iframeSelector) : page;
  for (const sel of selectors) {
    if (await scope.locator(sel).first().isVisible({ timeout: 500 }).catch(() => false)) return true;
  }
  return false;
}

async function checkCmp(cmp: CmpDefinition, url: string): Promise<{ outcome: Outcome; detail: string }> {
  let browser: Browser | null = null;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    const context = await browser.newContext({ locale: "de-DE", timezoneId: "Europe/Berlin" });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const scope = cmp.iframeSelector ? page.frameLocator(cmp.iframeSelector) : page;
    const shown = await scope
      .locator(cmp.container)
      .first()
      .waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    if (!shown) return { outcome: "SKIPPED", detail: "banner not shown from this region" };

    const accept = await anyVisible(page, cmp, cmp.acceptSelectors);
    const reject = await anyVisible(page, cmp, cmp.rejectSelectors);
    if (accept && reject) return { outcome: "PASS", detail: "container, accept and reject matched" };
    const missing = [!accept && "accept", !reject && "reject"].filter(Boolean).join(" + ");
    return { outcome: "DRIFT", detail: `banner visible but ${missing} selector(s) not found` };
  } catch (err) {
    return { outcome: "ERROR", detail: err instanceof Error ? err.message.split("\n")[0]! : String(err) };
  } finally {
    await browser?.close();
  }
}

async function main(): Promise<void> {
  const results: { name: string; outcome: Outcome; detail: string }[] = [];
  for (const [name, url] of Object.entries(REFERENCE_PAGES)) {
    const cmp = TOP_25_CMP_REGISTRY.find((c) => c.name === name);
    if (!cmp) {
      results.push({ name, outcome: "ERROR", detail: "not in registry" });
      continue;
    }
    const r = await checkCmp(cmp, url);
    results.push({ name, ...r });
    console.log(`${r.outcome.padEnd(8)} ${name.padEnd(14)} ${r.detail}`);
  }

  const drift = results.filter((r) => r.outcome === "DRIFT");
  const summary = [
    "## CMP selector canary",
    "",
    "| CMP | Result | Detail |",
    "| --- | --- | --- |",
    ...results.map((r) => `| ${r.name} | ${r.outcome} | ${r.detail.replace(/\|/g, "\\|")} |`),
  ].join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) {
    const fs = await import("node:fs/promises");
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
  }

  if (drift.length > 0) {
    console.error(`\n${drift.length} CMP(s) drifted: ${drift.map((d) => d.name).join(", ")}`);
    process.exit(1);
  }
}

void main();
