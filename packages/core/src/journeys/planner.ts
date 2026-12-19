// Turns a light crawl of a store (homepage + one product page) into suggested
// journeys written in the same plain English the calibrator compiles.

import { z } from "zod";
import { chatJson, type LlmConfig } from "../llm.ts";
import { BUILTIN_STEP_TEXT } from "./builtin-steps.ts";
import { BUY_NOW, CART_PATH, CHOOSE_OPTION, isAddToCartLabel, normalizeLabel } from "./commerce-words.ts";

export type SitePlatform =
  | "shopify"
  | "woocommerce"
  | "magento"
  | "bigcommerce"
  | "salesforce"
  | "prestashop"
  | "shopware"
  | "opencart"
  | "wix"
  | "squarespace"
  | "ecwid"
  | "unknown";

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
  if (/shopware/.test(h)) return "shopware";
  if (/catalog\/view\/(theme|javascript)|route=(common|product)\/|opencart/.test(h)) return "opencart";
  if (/wix\.com|wixstatic/.test(h)) return "wix";
  if (/squarespace/.test(h)) return "squarespace";
  if (/ecwid/.test(h)) return "ecwid";
  return "unknown";
}

const PRODUCT_PATH = /\/(products?|p|pd|pdp|item|items|dp|shop\/[^/]+\/[^/]+)\/[^/?#]+/i;
/** "/floral-kurta/2-26-306-A-H1.html": a slug folder and a SKU-like file name (Salesforce Commerce Cloud, Magento). */
const PRODUCT_FILE = /^\/[^/]+\/[^/]*\d[^/]*\.html?$/i;
// "/slug-1234", any ".html" page, or a long slug followed by a numeric ID ("/suede-classic-sneakers/399781").
const PRODUCT_PATH_LOOSE = /\/[a-z0-9-]+-\d{3,}(\.html)?$|\.html$|\/[a-z0-9]+(-[a-z0-9]+){2,}\/\d{4,}\/?$/i;
const NOT_PRODUCT = /\/(collections?|categor(y|ies)|cart|checkout|account|login|register|search|blogs?|pages|policies|help|faq|contact|about|wishlist|on\/demandware\.store)(\/|$|\?)/i;
// Words that mark info pages ("/shipping-handling-usa.html", "/aboutus-US.html"), matched as whole words.
const INFO_WORDS = new Set([
  "terms", "conditions", "condition", "privacy", "policy", "policies", "disclaimer", "about", "aboutus", "shipping", "delivery",
  "return", "returns", "refund", "refunds", "track", "tracking", "faq", "faqs", "help", "contact", "contactus", "career", "careers",
  "jobs", "locator", "sitemap", "blog", "blogs", "press", "cookie", "cookies", "legal", "imprint", "warranty", "guarantee", "financing",
  "finance", "credit", "klarna", "afterpay", "sustainability", "charity", "donate", "donation", "stockists", "affiliate", "affiliates",
  "ambassador", "ambassadors", "wholesale", "reviews", "testimonials", "accessibility", "newsletter", "unsubscribe",
  // The same pages in the languages SignalGuard's customers sell in (accents dropped).
  "polityka", "prywatnosci", "regulamin", "datenschutz", "impressum", "agb", "widerruf", "versand", "lieferung", "privacidad", "envios",
  "devoluciones", "livraison", "retours", "confidentialite", "mentions", "cgv", "spedizione", "resi", "verzending", "retourneren",
  "integritet", "villkor", "fragt", "levering", "kontakt", "kundeservice", "kundenservice",
]);
/** A page dated in its slug ("-21-08-2026", "-2026"): a campaign, a policy version or a news post. */
const DATED_SLUG = /-(\d{1,2}-\d{1,2}-)?(19|20)\d{2}(\.html?)?$/;
/** A SKU-like token in a file name: three digits or more ("212106", "2-26-306"), or letters and digits mixed ("POD001K", "26WWVW43"). */
const SKU_TOKEN = /(^|[^a-z0-9])(\d{3,}|(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{4,})([^a-z0-9]|$)/i;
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
/** How much a path looks like a product page: 10 product folder, 8 SKU-like file, 4 loose (a number or .html at the end), 0 not. */
export function productPathScore(pathname: string): number {
  if (NOT_PRODUCT.test(pathname)) return 0;
  if (PRODUCT_PATH.test(pathname)) return 10;
  const file = (pathname.split("/").pop() ?? "").replace(/\.html?$/i, "");
  // "/int/5-year-guarantee.html" has a digit but no SKU: only a loose match at best.
  if (PRODUCT_FILE.test(pathname) && SKU_TOKEN.test(file) && !isInfoSegment(file, true)) return 8;
  const last = pathname.replace(/\/$/, "").split("/").pop() ?? "";
  if (PRODUCT_PATH_LOOSE.test(pathname) && !isInfoSegment(last, true) && !DATED_SLUG.test(last)) return 4;
  return 0;
}

export function rankProductLinks(links: ScannedLink[], hostname: string): string[] {
  const scored = new Map<string, number>();
  for (const l of links) {
    const u = sameSite(l.href, hostname);
    if (!u) continue;
    let score = productPathScore(u.pathname);
    if (!score) continue;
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
    if (!u || u.pathname === "/" || NOT_LISTING.test(u.pathname) || CART_PATH.test(`${u.pathname}${u.search}`)) continue;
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

const CART_LINK = CART_PATH;

function tidy(text: string) {
  return text.replace(/\s+/g, " ").trim().slice(0, 40);
}

/** The option a picker chooses, for the step wording: "Select Size:" → "size", "Choose your colour" → "colour". */
export function optionWord(label: string): string {
  const word = tidy(label.split(":")[0] ?? "")
    .toLowerCase()
    .replace(/^(please )?(select|choose|pick)( an?| your| the)? /, "")
    .trim();
  return word || "size";
}

/** Finds a lead form worth monitoring: one with an email (or phone) field. */
export function findLeadForm(page: ScannedPage | null): ScannedForm | null {
  if (!page) return null;
  return (
    page.forms.find((f) => f.fields.some((x) => x.type === "email" || /e-?mail/i.test(x.label))) ??
    null
  );
}

/**
 * Rule-based plan. Always available, and the only source of checkout plans: their steps are
 * SignalGuard's built-in steps, which find the cookie banner, size picker, Add to cart button,
 * cart and checkout button afresh on every run, in any language and on any platform.
 */
export function planJourneysHeuristic(scan: SiteScan): PlannedJourney[] {
  const plans: PlannedJourney[] = [];
  const consentStep = scan.cmpDetected ? [BUILTIN_STEP_TEXT.acceptCookies] : [];

  if (scan.product) {
    const notes: string[] = [];
    const form = scan.product.productForm;
    const formLabel = form?.submitText && isAddToCartLabel(form.submitText) ? form.submitText : null;
    const addBtn = formLabel ?? scan.product.buttons.find((b) => isAddToCartLabel(b) && !/quick/i.test(b));
    // "Select a size" until a size is chosen: the Add to cart button appears after the size step.
    const addAfterChoice = Boolean(form?.hasVariantPicker && (!form.submitText || CHOOSE_OPTION.test(normalizeLabel(form.submitText))));
    if (!addBtn && !addAfterChoice) {
      notes.push(
        scan.product.buttons.some((b) => BUY_NOW.test(normalizeLabel(b)))
          ? "This product only has a Buy now button, which skips the cart; the cart step will find an empty cart."
          : "No Add to cart button text was read on the product page; run a calibration to check the product is in stock."
      );
    }
    const variantStep =
      form?.hasVariantPicker ? [`Select the first available ${optionWord(form.variantLabel)}`] : [];
    const steps = [...consentStep, ...variantStep, BUILTIN_STEP_TEXT.addToCart, BUILTIN_STEP_TEXT.openCart, BUILTIN_STEP_TEXT.checkout];
    notes.push("Stops on the first checkout page: SignalGuard never enters payment details or places an order.");
    if (scan.platform === "shopify") notes.push("Shopify store: the checkout step lands on Shopify's hosted checkout.");
    plans.push({
      kind: "checkout",
      name: "Checkout funnel",
      start_url: scan.product.url,
      steps,
      confidence: addBtn || addAfterChoice ? "high" : "medium",
      notes,
    });
  }

  const leadPage = scan.leadPage ?? (findLeadForm(scan.home) ? scan.home : null);
  const form = findLeadForm(leadPage);
  if (leadPage && form) {
    const emailField = form.fields.find((x) => x.type === "email" || /e-?mail/i.test(x.label));
    const steps = [
      ...consentStep,
      // A placeholder address ("your@email.com") is no name for the field.
      `Fill the ${emailField?.label && !/@/.test(emailField.label) ? tidy(emailField.label) : "email"} field with qa+signalguard@example.com`,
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
 * Checkout plans come from the rules (built-in steps). When a key is set, the AI may word the
 * lead-form plan, using only start URLs the crawl actually visited; its output is validated and
 * anything off falls back to the rule-based plan.
 */
export async function planJourneys(scan: SiteScan, llm: LlmConfig | null): Promise<{ plans: PlannedJourney[]; source: "ai" | "rules" }> {
  const fallback = planJourneysHeuristic(scan);
  const ruleLead = fallback.find((p) => p.kind === "lead_form");
  if (!llm || !ruleLead) return { plans: fallback, source: "rules" };

  const allowedStarts = new Set([scan.home.url, scan.leadPage?.url].filter(Boolean) as string[]);
  const raw = await chatJson(llm, {
    schemaName: "journey_plan",
    schema: AI_SCHEMA,
    temperature: 0,
    system: [
      "You plan a synthetic browser journey that fills in and submits a lead or newsletter form, to verify tracking pixels fire on submit.",
      "Write each step as one short plain-English instruction a browser agent can execute: 'Fill the <field label> field with <value>', 'Click the <exact visible button text> button'.",
      "Fill every field that looks required (name, email, phone, company, message) with obvious test data: name SignalGuard Test, email qa+signalguard@example.com, phone +15555550100, company SignalGuard QA, message 'SignalGuard test, please ignore'.",
      "Never fill passwords or payment fields. Start with 'Accept the cookie banner' when a CMP is present.",
      `start_url must be one of: ${[...allowedStarts].join(", ")}.`,
      "Return exactly one journey of kind lead_form, or none when the crawl shows no usable form.",
    ].join("\n"),
    user: JSON.stringify({
      hostname: scan.hostname,
      cmp_detected: scan.cmpDetected,
      home: pageDigest(scan.home),
      lead_page: pageDigest(scan.leadPage),
      rule_based_draft: ruleLead,
    }),
  });
  const parsed = AiPlanSchema.safeParse(raw);
  const aiLead = parsed.success ? parsed.data.journeys.find((j) => j.kind === "lead_form" && allowedStarts.has(j.start_url)) : undefined;
  if (!aiLead) return { plans: fallback, source: "rules" };
  return { plans: [...fallback.filter((p) => p.kind !== "lead_form"), aiLead], source: "ai" };
}
