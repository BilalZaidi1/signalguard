import type { Browser, Page } from "playwright";
import {
  DEFAULT_BROWSER_USER_AGENT,
  PRICE_TEXT,
  SOLD_OUT_SOURCE,
  assertPublicHostnameDns,
  detectPlatform,
  findLeadForm,
  normalizeAndValidateTargetUrl,
  planJourneys,
  productPathScore,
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
import { findAddToCart } from "./commerce-steps.ts";
import { detectBotWall, explainBotWall } from "./bot-wall.ts";
import { catalogApiProducts, sitemapProductCandidates } from "./product-discovery.ts";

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

type PageExtras = {
  /** Main Add to cart buttons on the page (outside recommendation grids and quick views). */
  addButtons: number;
  classicForm: boolean;
  /** The main Add to cart button reads "Sold out" or similar. */
  soldOut: boolean;
  /** Structured data marks the page as a list of products (a category page), not one product. */
  listing: boolean;
  /** The journey's own finder sees one usable Add to cart button (or a size picker in front of it), not a set's several. */
  addUsable: boolean;
};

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
    const ld = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) => s.textContent ?? "");
    const ldListing = ld.some((t) => /"@type"\s*:\s*"(https?:\/\/schema\.org\/)?(ItemList|CollectionPage|OfferCatalog|SearchResultsPage)"/.test(t));
    const microdataProducts = document.querySelectorAll('[itemtype*="schema.org/Product"]').length;
    const ogProduct = /product/i.test(document.querySelector('meta[property="og:type"]')?.getAttribute("content") ?? "");
    const isProduct =
      (!ldListing && ld.some((t) => /"@type"\s*:\s*(\[[^\]]*?)?"(https?:\/\/schema\.org\/)?Product(Group)?"/.test(t))) ||
      ogProduct ||
      microdataProducts === 1;
    // Many product cards marked up as Products make a listing, unless the page says it is one product
    // (Desigual's product pages carry 20+ marked-up recommendation cards).
    const listing = ldListing || (microdataProducts > 2 && !ogProduct);
    const ADD = /^(add to (cart|bag|basket|trolley)|add\b(?! to (wish|fav|compare|list|registry))|buy now|in den warenkorb|ajouter au panier|añadir al carrito|aggiungi al carrello|toevoegen aan winkelwagen)/i;
    const NOT_MAIN = 'header, footer, nav, [role="dialog"], [aria-modal="true"], [class*="recommend" i], [class*="related" i], [class*="upsell" i], [class*="cross-sell" i], [class*="recently" i], [class*="quick" i], [class*="mini-cart" i], [class*="minicart" i], [class*="drawer" i]';
    const label = (b: Element) => (b instanceof HTMLInputElement ? b.value : text(b)) || b.getAttribute("aria-label") || "";
    const addButtons = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]')).filter(
      (b) => visible(b) && ADD.test(label(b).trim()) && !/quick/i.test(label(b))
    );
    const mainAdd = addButtons.find((b) => !b.parentElement?.closest(NOT_MAIN) && !/quick/i.test(String((b as HTMLElement).className))) ?? null;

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
    return { title: document.title, links, buttons, forms, hints, productForm, isProduct, listing, addButtons: addButtons.length, classicForm: Boolean(pf) };
  }, PRICE_TEXT.source);

  // The main Add to cart button in any language and on any platform (the same finder the journey uses).
  const add = await findAddToCart(page).catch(() => null);
  let productForm = data.productForm;
  if (!productForm && add?.found) {
    productForm = { submitText: add.label.slice(0, 40), hasVariantPicker: false, variantLabel: "" };
  }
  // Size and colour pickers, inside the product form or drawn outside it (Salesforce Commerce Cloud,
  // custom themes, stores that hide the Add to cart button until a size is chosen).
  let allOptionsSoldOut = false;
  if (productForm || data.isProduct) {
    const picker = await detectOptionPicker(page).catch(() => null);
    // Every size struck through (Gymshark, Salesforce stores): the product is sold out.
    // (With two groups, one group's sizes can depend on the colour chosen in the other.)
    allOptionsSoldOut = Boolean(picker?.found && picker.kind !== "dropdown" && picker.groups <= 1 && picker.total >= 2 && picker.available === 0);
    // A one-size product counts when its Add to cart button waits for the size to be chosen.
    const waits = Boolean(add?.needsOption || add?.disabled);
    if (picker?.found && (picker.kind === "dropdown" || picker.total >= 2 || (picker.total >= 1 && waits))) {
      productForm = {
        submitText: productForm?.submitText ?? "",
        hasVariantPicker: true,
        variantLabel: picker.label || productForm?.variantLabel || "",
      };
    }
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
    addButtons: add?.found ? add.count : data.addButtons,
    classicForm: data.classicForm,
    soldOut: Boolean(add?.found && add.soldOut) || allOptionsSoldOut || (!add?.found && data.isProduct && (await notifyMeShown(page))),
    listing: data.listing,
    // Three or more main buttons: an outfit or a set of products, each needing its own choices.
    addUsable: Boolean((add?.found || add?.needsOption || productForm?.hasVariantPicker) && (add?.count ?? 0) <= 2),
  };
}

/** A product page whose buy button reads "Notify me" or "Sold out" instead of Add to cart. */
async function notifyMeShown(page: Page): Promise<boolean> {
  return page
    .evaluate((src: string) => {
      const SOLD = new RegExp(src, "iu");
      // Only the product's own buy box counts: a sold-out product in a "you may also like" carousel
      // further down says nothing about this one.
      const OTHER_PRODUCTS =
        '[class*="recommend" i], [class*="related" i], [class*="carousel" i], [class*="slider" i], [class*="swiper" i], [class*="upsell" i], [class*="cross-sell" i], [class*="crosssell" i], [class*="you-may" i], [class*="complete-the-look" i]';
      return Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]')).some((b) => {
        const r = (b as HTMLElement).getBoundingClientRect();
        if (r.width < 40 || r.height < 16 || b.closest("header, footer, nav, [role='dialog']")) return false;
        if (r.top + window.scrollY > Math.max(1400, window.innerHeight * 1.6) || b.parentElement?.closest(OTHER_PRODUCTS)) return false;
        const t = ((b as HTMLElement).innerText || (b as HTMLInputElement).value || "").normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();
        return t.length <= 40 && SOLD.test(t);
      });
    }, SOLD_OUT_SOURCE)
    .catch(() => false);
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
  if (p.addButtons > 3) return false;
  return Boolean((p.isProduct && !p.listing) || p.classicForm || (p.productForm?.submitText && p.addButtons <= 2 && !p.listing));
}

const hostKey = (h: string) => h.toLowerCase().replace(/^www\./, "");

/** Why the scan planned less than a checkout journey, in words a store owner can act on. */
function planMessage(plans: PlannedJourney[], productTries: number, soldOut: number): string | null {
  if (plans.some((p) => p.kind === "checkout")) return null;
  if (soldOut > 0) {
    return `The product page${soldOut === 1 ? "" : "s"} SignalGuard opened ${soldOut === 1 ? "was" : "were"} sold out, so no checkout journey was planned. Scan again from an in-stock product page's URL.`;
  }
  if (plans.length > 0) {
    return productTries > 0
      ? "No Add to cart button was found on the product pages SignalGuard opened, so only a form journey was planned. To monitor checkout, scan again from an in-stock product page's URL."
      : "No product page was found from the homepage, so only a form journey was planned. To monitor checkout, scan again from an in-stock product page's URL.";
  }
  return productTries > 0
    ? `Opened ${productTries} page${productTries === 1 ? "" : "s"} that looked like products, but none had an Add to cart button, and no form with an email field was found. Scan again from an in-stock product page's URL, or enter the steps yourself.`
    : "No product page or form with an email field was found. Scan again from an in-stock product page's URL, or enter the steps yourself.";
}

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
    const wall = await detectBotWall(page, res);
    if (wall) return result("waf_blocked", { message: explainBotWall(wall) });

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
    let soldOutSeen = 0;
    /** A product page with no Add to cart button in sight (a bundle builder, a button only in a popup): a last resort. */
    let fallbackProduct: (ScannedPage & PageExtras) | null = null;
    /** Opens candidates in rank order and returns the first in-stock product page. */
    const tryProducts = async (urls: string[], max: number): Promise<(ScannedPage & PageExtras) | null> => {
      for (const url of urls.filter((u) => !tried.has(u)).slice(0, max)) {
        if (timeLeft() < 10_000) return null;
        tried.add(url);
        if (!(await open(url).then(() => true, () => false))) continue;
        // A product page can redirect to a bot wall too; stop reading pages that aren't the store's.
        if (await detectBotWall(page, null)) continue;
        const p = await readPageSettled(page).catch(() => null);
        if (!p || !/^https?:/i.test(p.url)) continue;
        const ok = looksLikeProduct(p);
        if (ok && p.soldOut) soldOutSeen++;
        visited.push({ kind: ok ? "product" : "other", url: p.url, title: p.title });
        if (ok && !p.soldOut) {
          if (p.addUsable) return p;
          fallbackProduct ??= p;
        }
      }
      return null;
    };
    /** Back on the store's origin, so same-origin catalog requests work after a failed navigation. */
    const onStore = async () => {
      try {
        if (new URL(page.url()).hostname === crawlHost) return true;
      } catch {
        // about:blank or an error page
      }
      return open(home.url).then(() => true, () => false);
    };

    // The start URL may already be a product page (a user can scan from one). A homepage with a
    // featured product is only a last resort: a real product page makes a steadier journey.
    const homeIsProduct = looksLikeProduct(home) && !home.soldOut;
    const rootLike = /^\/([a-z]{2}([-_][a-z]{2})?\/?)?$/i.test(new URL(home.url).pathname);
    let product: (ScannedPage & PageExtras) | null = homeIsProduct && !rootLike ? home : null;
    if (!product) {
      // The platform's own catalog knows which products are in stock.
      const api = await catalogApiProducts(page, platform).catch(() => ({ urls: [] as string[] }));
      product = await tryProducts(api.urls, 3);
    }
    // Homepage links that clearly name a product page come first. Weak ones (any page ending in
    // .html or a number) wait until the sitemap has had its turn: on many stores they are info pages.
    const homeLinks = rankProductLinks(home.links, crawlHost);
    const strong = (u: string) => {
      try {
        return productPathScore(new URL(u).pathname) >= 8;
      } catch {
        return false;
      }
    };
    if (!product) product = await tryProducts(homeLinks.filter(strong), 3);
    if (!product && timeLeft() > 18_000 && (await onStore())) {
      // Sitemaps (and Shopping feeds) list every product on almost any platform.
      const sm = await sitemapProductCandidates(page, crawlHost, Math.min(9_000, timeLeft() - 15_000));
      product = await tryProducts(sm.urls, 3);
    }
    if (!product) product = await tryProducts(homeLinks.filter((u) => !strong(u)), 2);
    if (!product) {
      for (const listingUrl of rankListingLinks(home.links, crawlHost).slice(0, 2)) {
        if (timeLeft() < 15_000) break;
        if (tried.has(listingUrl)) continue;
        tried.add(listingUrl);
        if (!(await open(listingUrl).then(() => true, () => false))) continue;
        const listPage = await readPageSettled(page).catch(() => null);
        if (!listPage || !/^https?:/i.test(listPage.url)) continue;
        visited.push({ kind: "listing", url: listPage.url, title: listPage.title });
        product = await tryProducts(rankProductLinks(listPage.links, crawlHost), 2);
        if (product) break;
      }
    }

    if (!product && homeIsProduct && home.addUsable) product = home;
    if (!product) product = fallbackProduct ?? (homeIsProduct ? home : null);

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
        // A slow page is still read; one that failed to open shows the browser's own error page
        // (chrome-error://), which is skipped.
        await open(leadLink.href).catch(() => null);
        const p = await readPageSettled(page).catch(() => null);
        if (p && /^https?:/i.test(p.url)) {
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
      message: planMessage(plans, productTries, soldOutSeen),
    });
  } catch (err) {
    return result("error", { message: err instanceof Error ? err.message.split("\n")[0]! : "Unexpected error" });
  } finally {
    await context.close().catch(() => {});
  }
}
