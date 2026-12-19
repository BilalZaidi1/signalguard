// Finds product pages a journey can start from, beyond the links on the homepage: the store's own
// catalog API (Shopify, WooCommerce), which also says what is in stock, then its XML sitemaps, which
// list every product on almost any platform. Requests are same-origin fetches made from the store's
// own page, so they carry nothing a normal visitor's browser wouldn't.

import type { Page } from "playwright";
import { rankProductLinks, type SitePlatform } from "@signalguard/core";

interface FetchedText {
  status: number;
  type: string;
  text: string;
  url: string;
}

/** A same-origin GET from inside the page, with a timeout and a size cap. */
async function fetchSameOrigin(page: Page, path: string, ms = 6_000, maxChars = 4_000_000): Promise<FetchedText | null> {
  return page
    .evaluate(
      async (arg: { path: string; ms: number; maxChars: number }) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), arg.ms);
        try {
          const url = new URL(arg.path, location.origin);
          if (url.origin !== location.origin) return null;
          const res = await fetch(url.toString(), {
            signal: ctrl.signal,
            credentials: "same-origin",
            headers: { accept: "application/json, application/xml, text/xml, text/plain, */*" },
          });
          const text = (await res.text()).slice(0, arg.maxChars);
          return { status: res.status, type: res.headers.get("content-type") ?? "", text, url: res.url };
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      },
      { path, ms, maxChars }
    )
    .catch(() => null);
}

/** Products a monitored checkout shouldn't start from. */
const NOT_A_PRODUCT =
  /gift ?cards?|e-?gift|giftcard|gutschein|carte cadeau|insurance|package protection|shipping protection|warranty|donation|\btip\b|\broute\b|sample|test product|do not (buy|purchase)|membership|subscription box|bundle builder/i;

/** Evenly spread picks from a list (sitemaps are often ordered oldest first). */
function spread<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(items[Math.round((i * (items.length - 1)) / (n - 1))]!);
  return [...new Set(out)];
}

/** Shopify's public catalog: in-stock products with a price, skipping gift cards and add-ons. */
async function shopifyProducts(page: Page, origin: string): Promise<string[]> {
  const root = await page.evaluate(() => ((window as unknown as { Shopify?: { routes?: { root?: string } } }).Shopify?.routes?.root as string) || "/").catch(() => "/");
  const r = await fetchSameOrigin(page, `${root}products.json?limit=60`, 6_000, 3_000_000);
  if (!r || r.status !== 200 || !/json/i.test(r.type)) return [];
  type ShopifyProduct = { handle?: string; title?: string; product_type?: string; variants?: { available?: boolean; price?: string }[] };
  let products: ShopifyProduct[] = [];
  try {
    products = (JSON.parse(r.text) as { products?: ShopifyProduct[] }).products ?? [];
  } catch {
    return [];
  }
  const usable = products.filter(
    (p) =>
      p.handle &&
      !NOT_A_PRODUCT.test(`${p.title ?? ""} ${p.handle} ${p.product_type ?? ""}`) &&
      (p.variants ?? []).some((v) => v.available !== false && Number(v.price ?? 0) > 0)
  );
  // Products with a single in-stock variant first: fewer choices to make before Add to cart.
  usable.sort((a, b) => (a.variants?.length ?? 9) - (b.variants?.length ?? 9));
  return usable.slice(0, 6).map((p) => new URL(`${root}products/${p.handle}`, origin).toString());
}

/** WooCommerce's Store API: purchasable, in-stock simple products first. */
async function wooProducts(page: Page): Promise<string[]> {
  for (const path of [
    "/wp-json/wc/store/v1/products?per_page=24&stock_status=instock",
    "/wp-json/wc/store/products?per_page=24",
    "/?rest_route=/wc/store/v1/products&per_page=24",
  ]) {
    const r = await fetchSameOrigin(page, path, 6_000, 3_000_000);
    if (!r || r.status !== 200 || !/json/i.test(r.type)) continue;
    type WooProduct = { permalink?: string; name?: string; type?: string; is_purchasable?: boolean; is_in_stock?: boolean; prices?: { price?: string } };
    let products: WooProduct[] = [];
    try {
      const parsed = JSON.parse(r.text) as unknown;
      products = Array.isArray(parsed) ? (parsed as WooProduct[]) : [];
    } catch {
      continue;
    }
    const usable = products.filter(
      (p) =>
        p.permalink &&
        p.is_purchasable !== false &&
        p.is_in_stock !== false &&
        (p.type === "simple" || p.type === "variable") &&
        Number(p.prices?.price ?? 1) > 0 &&
        !NOT_A_PRODUCT.test(`${p.name ?? ""} ${p.permalink}`)
    );
    usable.sort((a, b) => (a.type === "simple" ? 0 : 1) - (b.type === "simple" ? 0 : 1));
    if (usable.length) return usable.slice(0, 6).map((p) => p.permalink!);
  }
  return [];
}

const LOC = /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi;
const PRODUCT_SITEMAP = /product|produkt|produit|producto|prodotto|artikel|articles?|items?|catalog|pdp/i;
const decodeXml = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** Product URLs from the store's XML sitemaps (robots.txt first, then the usual locations). */
async function sitemapProducts(page: Page, origin: string, hostname: string, budgetMs: number): Promise<string[]> {
  const until = Date.now() + budgetMs;
  const queue: string[] = [];
  const robots = await fetchSameOrigin(page, "/robots.txt", 4_000, 200_000);
  if (robots?.status === 200) {
    for (const m of robots.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)) queue.push(m[1]!.trim());
  }
  queue.push("/sitemap.xml", "/sitemap_index.xml", "/xmlsitemap.php");
  const seen = new Set<string>();
  const productUrls: string[] = [];
  const otherUrls: string[] = [];
  let fetched = 0;
  while (queue.length && fetched < 6 && Date.now() < until) {
    let next: URL;
    try {
      next = new URL(queue.shift()!, origin);
    } catch {
      continue;
    }
    // Same origin only (fetches run in the store's page), and no gzip (the browser won't unpack it).
    if (next.origin !== origin || /\.gz($|\?)/i.test(next.pathname) || seen.has(next.toString())) continue;
    seen.add(next.toString());
    fetched++;
    const r = await fetchSameOrigin(page, `${next.pathname}${next.search}`, Math.min(7_000, Math.max(1_000, until - Date.now())));
    if (!r || r.status !== 200 || !/<(urlset|sitemapindex)\b/i.test(r.text.slice(0, 2_000))) continue;
    const locs = [...r.text.matchAll(LOC)].map((m) => decodeXml(m[1]!));
    if (/<sitemapindex\b/i.test(r.text.slice(0, 2_000))) {
      // An index: open product sitemaps first, otherwise the first couple of children.
      const children = locs.filter((u) => !/\.gz($|\?)/i.test(u));
      const products = children.filter((u) => PRODUCT_SITEMAP.test(u.split("/").pop() ?? u));
      queue.unshift(...(products.length ? products.slice(0, 2) : children.slice(0, 2)));
      continue;
    }
    if (PRODUCT_SITEMAP.test(next.pathname.split("/").pop() ?? "")) productUrls.push(...locs);
    else otherUrls.push(...locs);
    if (productUrls.length >= 10) break;
  }
  const sameSite = (u: string) => {
    try {
      const h = new URL(u).hostname.replace(/^www\./, "");
      const want = hostname.replace(/^www\./, "");
      return h === want || h.endsWith(`.${want}`) || want.endsWith(`.${h}`);
    } catch {
      return false;
    }
  };
  const fromProducts = productUrls.filter((u) => sameSite(u) && !NOT_A_PRODUCT.test(u) && new URL(u).pathname.length > 1);
  if (fromProducts.length) return spread(fromProducts, 8);
  // A mixed sitemap: keep the URLs that look most like product pages.
  const ranked = rankProductLinks(
    otherUrls.filter(sameSite).map((href) => ({ text: "", href, nav: false, price: false })),
    hostname
  ).filter((u) => !NOT_A_PRODUCT.test(u));
  return spread(ranked.slice(0, 60), 8);
}

export interface ProductCandidates {
  urls: string[];
  source: "catalog_api" | "sitemap" | null;
}

/** In-stock products from the platform's catalog API (Shopify, WooCommerce). Call from a page on the store. */
export async function catalogApiProducts(page: Page, platform: SitePlatform): Promise<ProductCandidates> {
  let origin: string;
  try {
    origin = new URL(page.url()).origin;
  } catch {
    return { urls: [], source: null };
  }
  const urls = platform === "shopify" ? await shopifyProducts(page, origin) : platform === "woocommerce" ? await wooProducts(page) : [];
  return { urls, source: urls.length ? "catalog_api" : null };
}

/** Product pages listed in the store's sitemaps. Call from a page on the store's origin. */
export async function sitemapProductCandidates(page: Page, hostname: string, budgetMs = 9_000): Promise<ProductCandidates> {
  let origin: string;
  try {
    origin = new URL(page.url()).origin;
  } catch {
    return { urls: [], source: null };
  }
  const urls = await sitemapProducts(page, origin, hostname, budgetMs).catch(() => []);
  return { urls, source: urls.length ? "sitemap" : null };
}
