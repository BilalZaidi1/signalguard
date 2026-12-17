import type { Browser, Page } from "playwright";
import {
  DEFAULT_BROWSER_USER_AGENT,
  PRICE_TEXT,
  assertPublicHostnameDns,
  detectPlatform,
  findLeadForm,
  normalizeAndValidateTargetUrl,
  planJourneys,
  rankListingLinks,
  rankProductLinks,
  sameRegistrableDomain,
  type LlmConfig,
  type PlannedJourney,
  type ScannedPage,
  type SiteScan,
} from "@signalguard/core";
import { detectAndClickCmp } from "../cmp/registry.ts";
import { installEvaluateShim } from "./browser-shim.ts";
import { detectOptionPicker } from "./option-picker.ts";

export interface SiteScanInput {
  startUrl: string;
  customUserAgent?: string | null;
  customHeader?: { key: string; value: string } | null;
  llm: LlmConfig | null;
}

export interface SiteScanRedirect {
  from: string;
  to: string;
  /** Same registrable domain (a country store like us.khaadi.com), not a different site. */
  same_site: boolean;
}

export interface SiteScanResult {
  status: "ok" | "waf_blocked" | "error";
  platform: SiteScan["platform"];
  cmp_detected: string | null;
  pages_visited: { kind: "home" | "listing" | "product" | "lead" | "other"; url: string; title: string }[];
  plans: PlannedJourney[];
  plan_source: "ai" | "rules";
  message: string | null;
  /** Set when the start URL sent the browser to another host; the crawl continued there. */
  redirect: SiteScanRedirect | null;
  duration_ms: number;
}

const LEAD_PATH = /\/(contact|demo|quote|get-started|request|book|newsletter|signup|sign-up)(\/|$|-)/i;
/** Crawl budget, so the scan fits the web app's request timeout. */
const CRAWL_BUDGET_MS = 50_000;

type PageExtras = { addButtons: number; classicForm: boolean };

/** Reads links, buttons, forms, product signals and platform hints from the current page. */
async function readPage(page: Page): Promise<ScannedPage & PageExtras> {
  const data = await page.evaluate((priceSource: string) => {
    const priceRe = new RegExp(priceSource, "i");
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const s = window.getComputedStyle(el as HTMLElement);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const text = (el: Element) => ((el as HTMLElement).innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    const links = Array.from(document.querySelectorAll("a[href]"))
      .slice(0, 700)
      .map((a) => {
        const t = text(a).slice(0, 80);
        // Product tiles often wrap only the image in the link; the price sits next to it.
        const tile = a.closest('li, article, [class*="product" i], [class*="tile" i], [class*="card" i], [class*="item" i]');
        const tileText = tile && tile !== document.body && (tile.textContent ?? "").length < 400 ? tile.textContent ?? "" : "";
        return {
          text: t,
          href: (a as HTMLAnchorElement).href,
          nav: Boolean(a.closest('header, nav, [role="navigation"], [class*="menu" i], [class*="navigation" i]')),
          price: priceRe.test(t) || priceRe.test(tileText),
        };
      });
    const buttons = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"]'))
      .filter(visible)
      .map((b) => (b instanceof HTMLInputElement ? b.value : text(b)) || b.getAttribute("aria-label") || "")
      .filter((t) => t.length > 0 && t.length < 60)
      .slice(0, 80);
    // Forms that are part of the page. A popup's sign-up form appears unreliably (delays, once per
    // visitor) and journeys close popups before each step, so it can't anchor a monitored journey.
    const POPUP = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, .modal, [class*="popup" i], [id*="popup" i], [class*="klaviyo" i], [class*="privy" i], [class*="omnisend" i], [class*="justuno" i], [id*="attentive" i], [class*="lightbox" i], [class*="interstitial" i]';
    const forms = Array.from(document.querySelectorAll("form"))
      .filter((f) => visible(f) && !f.closest(POPUP))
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
    if (w.prestashop) hints.push("prestashop");
    const gen = document.querySelector('meta[name="generator"]')?.getAttribute("content");
    if (gen) hints.push(gen);
    hints.push(...Array.from(document.scripts).slice(0, 60).map((s) => s.src).filter(Boolean));
    hints.push(...Array.from(document.querySelectorAll('link[rel="stylesheet"]')).slice(0, 20).map((l) => (l as HTMLLinkElement).href));

    // Product signals: structured data, and the main Add to cart button outside recommendation grids.
    const isProduct =
      Array.from(document.querySelectorAll('script[type="application/ld+json"]')).some((s) =>
        /"@type"\s*:\s*(\[[^\]]*?)?"(https?:\/\/schema\.org\/)?Product(Group)?"/.test(s.textContent ?? "")
      ) ||
      /product/i.test(document.querySelector('meta[property="og:type"]')?.getAttribute("content") ?? "") ||
      Boolean(document.querySelector('[itemtype*="schema.org/Product"]'));
    const ADD = /^(add to (cart|bag|basket|trolley)|add\b(?! to (wish|fav|compare|list|registry))|buy now|in den warenkorb|ajouter au panier|añadir al carrito|aggiungi al carrello|toevoegen aan winkelwagen)/i;
    const NOT_MAIN = 'header, footer, nav, [role="dialog"], [aria-modal="true"], [class*="recommend" i], [class*="related" i], [class*="upsell" i], [class*="cross-sell" i], [class*="recently" i], [class*="quick" i], [class*="mini-cart" i], [class*="minicart" i], [class*="drawer" i]';
    const label = (b: Element) => (b instanceof HTMLInputElement ? b.value : text(b)) || b.getAttribute("aria-label") || "";
    const addButtons = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]')).filter(
      (b) => visible(b) && ADD.test(label(b).trim()) && !/quick/i.test(label(b))
    );
    const mainAdd = addButtons.find((b) => !b.closest(NOT_MAIN)) ?? null;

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
    } else if (mainAdd) {
      productForm = { submitText: label(mainAdd).slice(0, 40), hasVariantPicker: false, variantLabel: "" };
    }
    return { title: document.title, links, buttons, forms, hints, productForm, isProduct, addButtons: addButtons.length, classicForm: Boolean(pf) };
  }, PRICE_TEXT.source);

  // Size and colour pickers drawn outside a product form (Salesforce Commerce Cloud, custom themes).
  let productForm = data.productForm;
  if (productForm && !data.classicForm) {
    const picker = await detectOptionPicker(page).catch(() => null);
    if (picker?.found) productForm = { ...productForm, hasVariantPicker: true, variantLabel: picker.label };
  }
  return {
    url: page.url(),
    title: data.title,
    links: data.links,
    buttons: data.buttons,
    forms: data.forms,
    platformHints: data.hints,
    productForm,
    isProduct: data.isProduct,
    addButtons: data.addButtons,
    classicForm: data.classicForm,
  };
}

/** Late script redirects can replace the page mid-read; wait for the new page and read it once more. */
async function readPageSettled(page: Page): Promise<ScannedPage & PageExtras> {
  try {
    return await readPage(page);
  } catch (err) {
    if (!/context was destroyed|navigat|Target closed/i.test(err instanceof Error ? err.message : String(err))) throw err;
    await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 4_000 }).catch(() => {});
    return readPage(page);
  }
}

/** A real product page: structured data, a classic product form, or one main Add to cart button (not a grid of them). */
function looksLikeProduct(p: ScannedPage & PageExtras): boolean {
  return Boolean(p.isProduct || p.classicForm || (p.productForm?.submitText && p.addButtons <= 2));
}

const hostKey = (h: string) => h.toLowerCase().replace(/^www\./, "");

/**
 * Light crawl for journey planning: homepage, then up to three product candidates (via a
 * category page when the homepage links to none) and one lead-form page. When the start URL
 * redirects to another host (a country store), the crawl continues where the browser landed
 * and the redirect is reported. Every navigation is SSRF-checked.
 */
export async function scanSiteForJourneys(
  browser: Browser,
  input: SiteScanInput,
  /** Overridable for tests only (never from request input). */
  deps: { assertTarget?: (url: string) => Promise<URL> } = {}
): Promise<SiteScanResult> {
  const startedAt = Date.now();
  const deadline = startedAt + CRAWL_BUDGET_MS;
  const visited: SiteScanResult["pages_visited"] = [];
  let redirect: SiteScanRedirect | null = null;
  const result = (status: SiteScanResult["status"], extra: Partial<SiteScanResult> = {}): SiteScanResult => ({
    status,
    platform: "unknown",
    cmp_detected: null,
    pages_visited: visited,
    plans: [],
    plan_source: "rules",
    message: null,
    redirect,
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

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent: input.customUserAgent || DEFAULT_BROWSER_USER_AGENT,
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
    const timeLeft = () => deadline - Date.now();

    const res = await open(start.toString());
    const title = (await page.title().catch(() => "")).toLowerCase();
    if (res?.headers()["cf-mitigated"] === "challenge" || title.includes("just a moment")) {
      return result("waf_blocked", { message: "The site showed a bot challenge. Add a custom user agent or allowlist header in the domain settings." });
    }

    const cmp = await detectAndClickCmp(page, "detect_only").catch(() => ({ detected: null, clicked: false }));
    const home = await readPageSettled(page);
    visited.push({ kind: "home", url: home.url, title: home.title });

    // Country stores and moved sites: keep crawling where the browser actually landed.
    const landed = new URL(home.url);
    if (hostKey(landed.hostname) !== hostKey(start.hostname)) {
      redirect = { from: start.hostname, to: landed.hostname, same_site: sameRegistrableDomain(start.hostname, landed.hostname) };
    }
    const crawlHost = landed.hostname;
    const platform = detectPlatform(home.platformHints);

    const tried = new Set<string>([home.url]);
    /** Opens candidates in rank order and returns the first real product page. */
    const tryProducts = async (urls: string[], max: number): Promise<(ScannedPage & PageExtras) | null> => {
      for (const url of urls.filter((u) => !tried.has(u)).slice(0, max)) {
        if (timeLeft() < 10_000) return null;
        tried.add(url);
        if (!(await open(url).then(() => true, () => false))) continue;
        const p = await readPageSettled(page).catch(() => null);
        if (!p) continue;
        const ok = looksLikeProduct(p);
        visited.push({ kind: ok ? "product" : "other", url: p.url, title: p.title });
        if (ok) return p;
      }
      return null;
    };

    let product = await tryProducts(rankProductLinks(home.links, crawlHost), 3);
    if (!product) {
      for (const listingUrl of rankListingLinks(home.links, crawlHost).slice(0, 2)) {
        if (timeLeft() < 15_000) break;
        if (tried.has(listingUrl)) continue;
        tried.add(listingUrl);
        if (!(await open(listingUrl).then(() => true, () => false))) continue;
        const listPage = await readPageSettled(page).catch(() => null);
        if (!listPage) continue;
        visited.push({ kind: "listing", url: listPage.url, title: listPage.title });
        product = await tryProducts(rankProductLinks(listPage.links, crawlHost), 2);
        if (product) break;
      }
    }

    // Lead page: only look further when the homepage has no email form.
    let leadPage: ScannedPage | null = null;
    if (!findLeadForm(home) && timeLeft() > 8_000) {
      const leadLink = home.links.find((l) => {
        try {
          const u = new URL(l.href);
          return hostKey(u.hostname) === hostKey(crawlHost) && LEAD_PATH.test(u.pathname);
        } catch {
          return false;
        }
      });
      if (leadLink && !tried.has(leadLink.href)) {
        await open(leadLink.href).catch(() => null);
        const p = await readPageSettled(page).catch(() => null);
        if (p) {
          visited.push({ kind: "lead", url: p.url, title: p.title });
          if (findLeadForm(p)) leadPage = p;
        }
      }
    }

    const scan: SiteScan = { hostname: crawlHost, cmpDetected: cmp.detected, platform, home, product, leadPage };
    const { plans, source } = await planJourneys(scan, input.llm);
    const productTries = visited.filter((v) => v.kind === "product" || v.kind === "other").length;
    return result("ok", {
      platform,
      cmp_detected: cmp.detected,
      plans,
      plan_source: source,
      message:
        plans.length > 0
          ? null
          : productTries > 0
            ? `Opened ${productTries} page${productTries === 1 ? "" : "s"} that looked like products, but none had an Add to cart button, and no form with an email field was found. Enter an in-stock product URL and the steps yourself.`
            : "No product page or form with an email field was found from the homepage. Enter an in-stock product URL and the steps yourself.",
    });
  } catch (err) {
    return result("error", { message: err instanceof Error ? err.message.split("\n")[0]! : "Unexpected error" });
  } finally {
    await context.close().catch(() => {});
  }
}
