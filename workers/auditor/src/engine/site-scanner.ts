import type { Browser, Page } from "playwright";
import {
  assertPublicHostnameDns,
  detectPlatform,
  normalizeAndValidateTargetUrl,
  planJourneys,
  rankProductLinks,
  findLeadForm,
  type LlmConfig,
  type PlannedJourney,
  type ScannedPage,
  type SiteScan,
} from "@signalguard/core";
import { detectAndClickCmp } from "../cmp/registry.ts";
import { installEvaluateShim } from "./browser-shim.ts";

export interface SiteScanInput {
  startUrl: string;
  customUserAgent?: string | null;
  customHeader?: { key: string; value: string } | null;
  llm: LlmConfig | null;
}

export interface SiteScanResult {
  status: "ok" | "waf_blocked" | "error";
  platform: SiteScan["platform"];
  cmp_detected: string | null;
  pages_visited: { kind: "home" | "listing" | "product" | "lead"; url: string; title: string }[];
  plans: PlannedJourney[];
  plan_source: "ai" | "rules";
  message: string | null;
  duration_ms: number;
}

const LISTING_PATH = /\/(collections?|shop|categor(y|ies)|products?)(\/|$)/i;
const LEAD_PATH = /\/(contact|demo|quote|get-started|request|book|newsletter|signup|sign-up)(\/|$|-)/i;

/** Reads links, buttons, forms and platform hints from the current page. */
async function readPage(page: Page): Promise<ScannedPage> {
  const data = await page.evaluate(() => {
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const s = window.getComputedStyle(el as HTMLElement);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const text = (el: Element) => ((el as HTMLElement).innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    const links = Array.from(document.querySelectorAll("a[href]"))
      .slice(0, 600)
      .map((a) => ({ text: text(a).slice(0, 80), href: (a as HTMLAnchorElement).href }));
    const buttons = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"]'))
      .filter(visible)
      .map((b) => (b instanceof HTMLInputElement ? b.value : text(b)) || b.getAttribute("aria-label") || "")
      .filter((t) => t.length > 0 && t.length < 60)
      .slice(0, 80);
    const forms = Array.from(document.querySelectorAll("form"))
      .filter(visible)
      .slice(0, 8)
      .map((f) => {
        const fields = Array.from(f.querySelectorAll("input, textarea, select"))
          .filter((i) => !["hidden", "submit", "button"].includes((i as HTMLInputElement).type))
          .slice(0, 10)
          .map((i) => {
            const id = i.getAttribute("id");
            const label = (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent) || i.getAttribute("placeholder") || i.getAttribute("aria-label") || i.getAttribute("name") || "";
            return { label: label.replace(/\s+/g, " ").trim().slice(0, 40), type: (i as HTMLInputElement).type || i.tagName.toLowerCase() };
          });
        const submit = f.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
        const submitText = submit ? (submit instanceof HTMLInputElement ? submit.value : text(submit)) : "";
        return { fields, submitText: submitText.slice(0, 40) };
      })
      .filter((f) => f.fields.length > 0);
    const hints: string[] = [];
    const w = window as unknown as Record<string, unknown>;
    if (w.Shopify) hints.push("shopify");
    if (w.wc_add_to_cart_params || document.body.className.includes("woocommerce")) hints.push("woocommerce");
    if (w.BCData) hints.push("bigcommerce");
    const gen = document.querySelector('meta[name="generator"]')?.getAttribute("content");
    if (gen) hints.push(gen);
    hints.push(...Array.from(document.scripts).slice(0, 60).map((s) => s.src).filter(Boolean));
    const pf = document.querySelector('form[action*="/cart/add"], form.cart, form[data-product-form], form#product_addtocart_form');
    let productForm: { submitText: string; hasVariantPicker: boolean; variantLabel: string } | null = null;
    if (pf) {
      const sub = pf.querySelector('button[type="submit"], button[name="add"], input[type="submit"], button:not([type])');
      const picker = pf.querySelector('select[name^="option"], select[name*="size" i], fieldset input[type="radio"], variant-radios, variant-selects, select[name="id"]');
      const legend = pf.querySelector("legend, label.form__label, .product-form__input label");
      productForm = {
        submitText: sub ? (sub instanceof HTMLInputElement ? sub.value : text(sub)).slice(0, 40) : "",
        hasVariantPicker: Boolean(picker),
        variantLabel: (legend?.textContent ?? "").replace(/\s+/g, " ").trim().split(":")[0]!.slice(0, 20),
      };
    }
    return { title: document.title, links, buttons, forms, hints, productForm };
  });
  return { url: page.url(), title: data.title, links: data.links, buttons: data.buttons, forms: data.forms, platformHints: data.hints, productForm: data.productForm };
}

/**
 * Light crawl for journey planning: homepage, then (if needed) one listing page, one
 * product page and one lead-form page. Same-site only, every navigation SSRF-checked.
 */
export async function scanSiteForJourneys(
  browser: Browser,
  input: SiteScanInput,
  /** Overridable for tests only (never from request input). */
  deps: { assertTarget?: (url: string) => Promise<URL> } = {}
): Promise<SiteScanResult> {
  const startedAt = Date.now();
  const visited: SiteScanResult["pages_visited"] = [];
  const result = (status: SiteScanResult["status"], extra: Partial<SiteScanResult> = {}): SiteScanResult => ({
    status,
    platform: "unknown",
    cmp_detected: null,
    pages_visited: visited,
    plans: [],
    plan_source: "rules",
    message: null,
    duration_ms: Date.now() - startedAt,
    ...extra,
  });

  const assertTarget =
    deps.assertTarget ??
    (async (url: string) => {
      const u = normalizeAndValidateTargetUrl(url);
      await assertPublicHostnameDns(u.hostname);
      return u;
    });

  let start: URL;
  try {
    start = await assertTarget(input.startUrl);
  } catch (err) {
    return result("error", { message: err instanceof Error ? err.message : "Invalid URL" });
  }
  const hostname = start.hostname;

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
      const req = route.request();
      // No need for media while reading structure.
      if (["image", "media", "font"].includes(req.resourceType())) return route.abort();
      if (req.isNavigationRequest()) {
        try {
          await assertTarget(req.url());
        } catch {
          return route.abort("blockedbyclient");
        }
      }
      return route.continue();
    });
    const page = await context.newPage();

    const open = async (url: string) => {
      const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.waitForLoadState("networkidle", { timeout: 4_000 }).catch(() => {});
      return res;
    };

    const res = await open(start.toString());
    const title = (await page.title().catch(() => "")).toLowerCase();
    if (res?.headers()["cf-mitigated"] === "challenge" || title.includes("just a moment")) {
      return result("waf_blocked", { message: "The site showed a bot challenge. Add a custom user agent or allowlist header in the domain settings." });
    }

    const cmp = await detectAndClickCmp(page, "detect_only").catch(() => ({ detected: null, clicked: false }));
    const home = await readPage(page);
    visited.push({ kind: "home", url: home.url, title: home.title });
    const platform = detectPlatform(home.platformHints);

    // Product page: straight from the homepage, else via the first listing page.
    let productUrl = rankProductLinks(home.links, hostname)[0];
    if (!productUrl) {
      const listing = home.links.find((l) => {
        try {
          const u = new URL(l.href);
          return u.hostname.replace(/^www\./, "") === hostname.replace(/^www\./, "") && LISTING_PATH.test(u.pathname);
        } catch {
          return false;
        }
      });
      if (listing) {
        await open(listing.href).catch(() => null);
        const listPage = await readPage(page);
        visited.push({ kind: "listing", url: listPage.url, title: listPage.title });
        productUrl = rankProductLinks(listPage.links, hostname)[0];
      }
    }

    let product: ScannedPage | null = null;
    if (productUrl && Date.now() - startedAt < 45_000) {
      await open(productUrl).catch(() => null);
      product = await readPage(page);
      visited.push({ kind: "product", url: product.url, title: product.title });
    }

    // Lead page: only look further when the homepage has no email form.
    let leadPage: ScannedPage | null = null;
    if (!findLeadForm(home) && Date.now() - startedAt < 50_000) {
      const leadLink = home.links.find((l) => {
        try {
          const u = new URL(l.href);
          return u.hostname.replace(/^www\./, "") === hostname.replace(/^www\./, "") && LEAD_PATH.test(u.pathname);
        } catch {
          return false;
        }
      });
      if (leadLink) {
        await open(leadLink.href).catch(() => null);
        const p = await readPage(page);
        visited.push({ kind: "lead", url: p.url, title: p.title });
        if (findLeadForm(p)) leadPage = p;
      }
    }

    const scan: SiteScan = { hostname, cmpDetected: cmp.detected, platform, home, product, leadPage };
    const { plans, source } = await planJourneys(scan, input.llm);
    return result("ok", {
      platform,
      cmp_detected: cmp.detected,
      plans,
      plan_source: source,
      message: plans.length === 0 ? "No product page or lead form was found from the homepage. Enter the start URL and steps yourself." : null,
    });
  } catch (err) {
    return result("error", { message: err instanceof Error ? err.message.split("\n")[0]! : "Unexpected error" });
  } finally {
    await context.close().catch(() => {});
  }
}
