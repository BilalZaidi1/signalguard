// Turns a light crawl of a store (homepage + one product page) into suggested
// journeys written in the same plain English the calibrator compiles.

import { z } from "zod";
import { chatJson, type LlmConfig } from "../llm.ts";

export type SitePlatform = "shopify" | "woocommerce" | "magento" | "bigcommerce" | "salesforce" | "prestashop" | "wix" | "squarespace" | "unknown";

export interface ScannedLink {
  text: string;
  href: string;
  /** The link sits in the page header or main navigation. */
  nav?: boolean;
  /** The link (or the product tile around it) shows a price. */
  price?: boolean;
}

export interface ScannedForm {
  /** Visible label / placeholder / name of each field, plus its input type. */
  fields: { label: string; type: string }[];
  submitText: string;
}

export interface ScannedPage {
  url: string;
  title: string;
  links: ScannedLink[];
  /** Visible text of buttons and button-like elements. */
  buttons: string[];
  forms: ScannedForm[];
  /** Raw platform hints gathered in the page (globals, asset hosts, generator meta). */
  platformHints: string[];
  /** The main product form, when the page has one (e.g. Shopify's form[action*="/cart/add"]). */
  productForm?: { submitText: string; hasVariantPicker: boolean; variantLabel: string } | null;
  /** The page declares itself a product page (JSON-LD Product, og:type product or schema.org microdata). */
  isProduct?: boolean;
}

export interface SiteScan {
  hostname: string;
  cmpDetected: string | null;
  platform: SitePlatform;
  home: ScannedPage;
  product: ScannedPage | null;
  /** Page holding a lead/contact form, when one was found. */
  leadPage: ScannedPage | null;
}

export interface PlannedJourney {
  kind: "checkout" | "lead_form";
  name: string;
  start_url: string;
  steps: string[];
  confidence: "high" | "medium" | "low";
  notes: string[];
}

export function detectPlatform(hints: string[]): SitePlatform {
  const h = hints.join(" ").toLowerCase();
  if (/shopify|cdn\.shopify|myshopify/.test(h)) return "shopify";
  if (/woocommerce|wp-content\/plugins\/woocommerce/.test(h)) return "woocommerce";
  if (/demandware|salesforce commerce cloud|\/on\/demandware/.test(h)) return "salesforce";
  if (/magento|mage\/|static\/version/.test(h)) return "magento";
  if (/bigcommerce|cdn\d*\.bigcommerce/.test(h)) return "bigcommerce";
  if (/prestashop/.test(h)) return "prestashop";
  if (/wix\.com|wixstatic/.test(h)) return "wix";
  if (/squarespace/.test(h)) return "squarespace";
  return "unknown";
}

const PRODUCT_PATH = /\/(products?|p|item|items|dp|shop\/[^/]+\/[^/]+)\/[^/?#]+/i;
/** "/floral-kurta/2-26-306-A-H1.html": a slug folder and a SKU-like file name (Salesforce Commerce Cloud, Magento). */
const PRODUCT_FILE = /^\/[^/]+\/[^/]*\d[^/]*\.html?$/i;
const PRODUCT_PATH_LOOSE = /\/[a-z0-9-]+-\d{3,}(\.html)?$|\.html$/i;
const NOT_PRODUCT = /\/(collections?|categor(y|ies)|cart|checkout|account|login|register|search|blogs?|pages|policies|help|faq|contact|about|wishlist|on\/demandware\.store)(\/|$|\?)/i;
// Words that mark info pages ("/shipping-handling-usa.html", "/aboutus-US.html"), matched as whole words.
const INFO_WORDS = new Set([
  "terms", "conditions", "condition", "privacy", "policy", "policies", "disclaimer", "about", "aboutus", "shipping", "delivery",
  "return", "returns", "refund", "refunds", "track", "tracking", "faq", "faqs", "help", "contact", "contactus", "career", "careers",
  "jobs", "locator", "sitemap", "blog", "blogs", "press", "cookie", "cookies", "legal", "imprint", "warranty",
]);
// Also info pages when they end in .html, but real categories elsewhere ("/skin-care/", "/store/").
const INFO_WORDS_PAGE_ONLY = new Set(["care", "store", "stores", "exchange", "exchanges"]);

function isInfoSegment(segment: string, pageFile: boolean): boolean {
  const s = segment.toLowerCase();
  if (/size-?(guide|chart)/.test(s)) return true;
  return s.split(/[^a-z]+/).some((w) => INFO_WORDS.has(w) || (pageFile && INFO_WORDS_PAGE_ONLY.has(w)));
}

/** A price in the text: currency symbols, ISO codes and "Rs." on either side of the number. */
export const PRICE_TEXT =
  /[$€£¥₹₨₩₺₦₱]|\b(rs\.?|pkr|inr|usd|eur|gbp|aed|sar|qar|kwd|bdt|lkr|myr|sgd|aud|cad|nzd|zar|egp|idr|php|thb|chf|sek|nok|dkk|pln)\s?\d|\d\s?(rs\.?|pkr|inr|usd|eur|gbp|aed|sar|kr|zł|kč|lei)\b/i;

function sameSite(href: string, hostname: string): URL | null {
  try {
    const u = new URL(href);
    const host = u.hostname.replace(/^www\./, "");
    const want = hostname.replace(/^www\./, "");
    if (host !== want && !host.endsWith(`.${want}`)) return null;
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u;
  } catch {
    return null;
  }
}

/** Ranks links that look like individual product pages, best first. */
export function rankProductLinks(links: ScannedLink[], hostname: string): string[] {
  const scored = new Map<string, number>();
  for (const l of links) {
    const u = sameSite(l.href, hostname);
    if (!u || NOT_PRODUCT.test(u.pathname)) continue;
    let score = 0;
    if (PRODUCT_PATH.test(u.pathname)) score += 10;
    else if (PRODUCT_FILE.test(u.pathname)) score += 8;
    else if (PRODUCT_PATH_LOOSE.test(u.pathname) && !isInfoSegment(u.pathname.split("/").pop() ?? "", true)) score += 4;
    else continue;
    if (l.price || PRICE_TEXT.test(l.text) || /price|add to/i.test(l.text)) score += 3;
    if (l.text.trim().length > 3) score += 1;
    if (l.nav) score -= 1;
    if (/gift.?card/i.test(u.pathname)) score -= 6;
    u.hash = "";
    u.search = "";
    const key = u.toString();
    scored.set(key, Math.max(scored.get(key) ?? -Infinity, score));
  }
  return [...scored.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

const NOT_LISTING = /\/(cart|checkout|account|login|register|search|blogs?|pages|policies|help|faq|contact|about|wishlist|on\/demandware\.store)(\/|$|\?)/i;
const LISTING_PATH = /\/(collections?|shop|categor(y|ies)|products?|catalog|new-?in|new-?arrivals?|sale|women|men|kids|ready-to-wear|clothing|apparel|shoes|accessories)(\/|$)/i;

/**
 * Category or collection pages worth opening when the homepage links to no product:
 * known listing paths first, then short paths from the header navigation.
 */
export function rankListingLinks(links: ScannedLink[], hostname: string): string[] {
  const scored = new Map<string, number>();
  for (const l of links) {
    const u = sameSite(l.href, hostname);
    if (!u || u.pathname === "/" || NOT_LISTING.test(u.pathname)) continue;
    const segments = u.pathname.split("/").filter(Boolean);
    if (segments.length === 0 || segments.length > 3 || isInfoSegment(segments.at(-1) ?? "", false) || PRODUCT_PATH.test(u.pathname) || PRODUCT_FILE.test(u.pathname)) continue;
    let score = 0;
    if (LISTING_PATH.test(u.pathname)) score += 6;
    if (l.nav) score += 3;
    if (score === 0) continue;
    if (/\/collections?\/all\/?$/i.test(u.pathname)) score += 4;
    if (/gift|sale|clearance/i.test(u.pathname)) score -= 2;
    u.hash = "";
    u.search = "";
    const key = u.toString();
    scored.set(key, Math.max(scored.get(key) ?? -Infinity, score));
  }
  return [...scored.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

/**
 * Steps written as "Select the first available size" run with a built-in option picker
 * on every run (it skips sold-out sizes), instead of a selector compiled once.
 */
export const FIRST_AVAILABLE_OPTION_STEP = /^select (the )?first (available|in[- ]stock)\b/i;
/** Stored in place of a CSS selector for those steps. */
export const BUILTIN_FIRST_AVAILABLE_OPTION = "sg:first-available-option";

const ADD_TO_CART = /^(add to (cart|bag|basket|trolley)|add\b(?! to (wish|fav|compare|list|registry))|buy now|in den warenkorb|ajouter au panier|añadir al carrito|aggiungi al carrello|toevoegen aan winkelwagen)/i;
const CHECKOUT = /^(check ?out|proceed to checkout|go to checkout|secure checkout|zur kasse|commander|finalizar compra)/i;
const CART_LINK = /\/(cart|basket|bag)(\/|$|\?)/i;

function tidy(text: string) {
  return text.replace(/\s+/g, " ").trim().slice(0, 40);
}

/** Finds a lead form worth monitoring: one with an email (or phone) field. */
export function findLeadForm(page: ScannedPage | null): ScannedForm | null {
  if (!page) return null;
  return (
    page.forms.find((f) => f.fields.some((x) => x.type === "email" || /e-?mail/i.test(x.label))) ??
    null
  );
}

/** Rule-based plan. Always available; also the fallback when the AI planner is off or fails. */
export function planJourneysHeuristic(scan: SiteScan): PlannedJourney[] {
  const plans: PlannedJourney[] = [];
  const consentStep = scan.cmpDetected ? ["Click Accept all on the cookie banner"] : [];

  if (scan.product) {
    const notes: string[] = [];
    const form = scan.product.productForm;
    const formLabel = form?.submitText && !/^(sold out|unavailable|select|choose)/i.test(form.submitText.trim()) ? form.submitText : null;
    const addBtn = formLabel ?? scan.product.buttons.find((b) => ADD_TO_CART.test(b.trim()) && !/quick/i.test(b));
    const addLabel = addBtn ? tidy(addBtn).replace(/\s*[-–—·|]\s*([$€£₨₹]|rs\.?|pkr).*$/i, "") : "Add to cart";
    if (!addBtn) notes.push("No Add to cart button text was found on the product page; check the product is in stock.");
    const variantStep =
      form?.hasVariantPicker ? [`Select the first available ${tidy(form.variantLabel.split(":")[0] ?? "").toLowerCase() || "size"}`] : [];
    const cartViaLink = scan.product.links.some((l) => CART_LINK.test(l.href)) || scan.home.links.some((l) => CART_LINK.test(l.href));
    const steps = [
      ...consentStep,
      ...variantStep,
      `Click the ${addLabel} button`,
      cartViaLink ? "Open the cart" : "Open the cart drawer",
      "Click the Checkout button",
    ];
    if (scan.platform === "shopify") notes.push("Shopify store: the checkout step lands on Shopify's hosted checkout.");
    plans.push({
      kind: "checkout",
      name: "Checkout funnel",
      start_url: scan.product.url,
      steps,
      confidence: addBtn ? "high" : "medium",
      notes,
    });
  }

  const leadPage = scan.leadPage ?? (findLeadForm(scan.home) ? scan.home : null);
  const form = findLeadForm(leadPage);
  if (leadPage && form) {
    const emailField = form.fields.find((x) => x.type === "email" || /e-?mail/i.test(x.label));
    const steps = [
      ...consentStep,
      `Fill the ${emailField?.label ? tidy(emailField.label) : "email"} field with qa+signalguard@example.com`,
      `Click the ${form.submitText ? tidy(form.submitText) : "Submit"} button`,
    ];
    plans.push({
      kind: "lead_form",
      name: /newsletter|subscribe/i.test(form.submitText) ? "Newsletter signup" : "Lead form",
      start_url: leadPage.url,
      steps,
      confidence: "medium",
      notes: ["Submits a real form with a test address. Use it only if the form doesn't email customers or sales automatically."],
    });
  }
  return plans;
}

const AiPlanSchema = z.object({
  journeys: z
    .array(
      z.object({
        kind: z.enum(["checkout", "lead_form"]),
        name: z.string().min(2).max(60),
        start_url: z.string().url(),
        steps: z.array(z.string().min(3).max(200)).min(1).max(6),
        confidence: z.enum(["high", "medium", "low"]),
        notes: z.array(z.string().max(200)).max(3),
      })
    )
    .max(3),
});

const AI_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["journeys"],
  properties: {
    journeys: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "name", "start_url", "steps", "confidence", "notes"],
        properties: {
          kind: { type: "string", enum: ["checkout", "lead_form"] },
          name: { type: "string" },
          start_url: { type: "string" },
          steps: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 6 },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          notes: { type: "array", items: { type: "string" }, maxItems: 3 },
        },
      },
    },
  },
};

function pageDigest(p: ScannedPage | null) {
  if (!p) return null;
  return {
    url: p.url,
    title: p.title.slice(0, 120),
    buttons: [...new Set(p.buttons.map(tidy))].slice(0, 40),
    forms: p.forms.slice(0, 4),
    cart_links: p.links.filter((l) => CART_LINK.test(l.href)).slice(0, 3),
    main_product_form: p.productForm ?? null,
  };
}

/**
 * AI plan on top of the heuristic one. The model may only use start URLs that the
 * crawl actually visited, and its output is validated; anything off falls back.
 */
export async function planJourneys(scan: SiteScan, llm: LlmConfig | null): Promise<{ plans: PlannedJourney[]; source: "ai" | "rules" }> {
  const fallback = planJourneysHeuristic(scan);
  if (!llm) return { plans: fallback, source: "rules" };

  const allowedStarts = new Set([scan.home.url, scan.product?.url, scan.leadPage?.url].filter(Boolean) as string[]);
  const raw = await chatJson(llm, {
    schemaName: "journey_plan",
    schema: AI_SCHEMA,
    temperature: 0,
    system: [
      "You plan synthetic browser journeys that verify e-commerce tracking pixels fire on key steps.",
      "Write each step as one short plain-English instruction a browser agent can execute: 'Click the <exact visible button text> button', 'Open the cart', 'Fill the <field> field with <value>'.",
      "Use the exact button texts seen in the crawl. Start with accepting the cookie banner when a CMP is present.",
      "For the add-to-cart step use main_product_form.submitText when present, never a 'Quick add' button from a recommendations grid. If main_product_form.hasVariantPicker, add the step 'Select the first available <variantLabel, e.g. size>' with exactly that wording before adding to cart.",
      "A checkout journey starts on the product page and stops at the first checkout page: never enter payment details or place an order.",
      "For lead forms use the email qa+signalguard@example.com and never fill passwords or payment fields.",
      `start_url must be one of: ${[...allowedStarts].join(", ")}.`,
      "Return 1-3 journeys, best first. Omit a journey type when the crawl gives no evidence for it.",
    ].join("\n"),
    user: JSON.stringify({
      hostname: scan.hostname,
      platform: scan.platform,
      cmp_detected: scan.cmpDetected,
      home: pageDigest(scan.home),
      product: pageDigest(scan.product),
      lead_page: pageDigest(scan.leadPage),
      rule_based_draft: fallback,
    }),
  });
  const parsed = AiPlanSchema.safeParse(raw);
  if (!parsed.success) return { plans: fallback, source: "rules" };
  const plans: PlannedJourney[] = parsed.data.journeys.filter((j) => allowedStarts.has(j.start_url));
  if (plans.length === 0) return { plans: fallback, source: "rules" };
  // Keep any journey type the crawl proved exists but the model left out.
  for (const rule of fallback) if (!plans.some((p) => p.kind === rule.kind)) plans.push(rule);
  plans.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "checkout" ? -1 : 1));
  return { plans, source: "ai" };
}
