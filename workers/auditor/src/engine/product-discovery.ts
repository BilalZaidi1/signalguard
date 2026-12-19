// Finds product pages a journey can start from, beyond the links on the homepage: the store's own
// catalog API (Shopify, WooCommerce), which also says what is in stock, then its XML sitemaps, which
// list every product on almost any platform. Requests are same-origin fetches made from the store's
// own page, so they carry nothing a normal visitor's browser wouldn't.

import type { Page } from "playwright";
import { DEFAULT_BROWSER_USER_AGENT, normalizeAndValidateTargetUrl, productPathScore, type SitePlatform } from "@signalguard/core";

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
          let text: string;
          if (/\.gz($|\?)/i.test(url.pathname) || /gzip/i.test(res.headers.get("content-type") ?? "")) {
            // A gzipped sitemap file (not a gzip transfer encoding, which fetch already undoes): unpack it here.
            const bytes = new Uint8Array(await res.arrayBuffer());
            if (bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== "undefined") {
              const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TextDecoderStream()).getReader();
              text = "";
              while (text.length < arg.maxChars) {
                const chunk = await reader.read();
                if (chunk.done) break;
                text += chunk.value;
              }
              reader.cancel().catch(() => {});
            } else {
              text = new TextDecoder().decode(bytes);
            }
          } else {
            text = await res.text();
          }
          return { status: res.status, type: res.headers.get("content-type") ?? "", text: text.slice(0, arg.maxChars), url: res.url };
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

/**
 * A GET made by the scanner itself rather than the page, for the sitemap files a store's own
 * robots.txt or sitemap index lists on another host (a CDN, say), which the page can't read. Public
 * hosts only, redirects checked one by one, gzipped files unpacked, and the text capped.
 */
async function fetchDirect(rawUrl: string, ms = 7_000, maxChars = 4_000_000): Promise<FetchedText | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    let url = normalizeAndValidateTargetUrl(rawUrl);
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(url.toString(), {
        signal: ctrl.signal,
        redirect: "manual",
        headers: { accept: "application/xml, text/xml, text/plain, */*", "user-agent": DEFAULT_BROWSER_USER_AGENT },
      });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!next) break;
      await res.body?.cancel().catch(() => {});
      url = normalizeAndValidateTargetUrl(new URL(next, url).toString());
      res = null;
    }
    if (!res?.body) return null;
    const type = res.headers.get("content-type") ?? "";
    // (Loosely typed: the DOM and Workers stream typings disagree on the byte array's generic.)
    let stream: ReadableStream = res.body as ReadableStream;
    if (/\.gz($|\?)/i.test(url.pathname) || /gzip/i.test(type)) {
      // Peek at the first bytes: unpack only a real gzip file (fetch already undoes a gzip transfer encoding).
      const [peek, rest] = stream.tee();
      const head = await peek.getReader().read();
      peek.cancel().catch(() => {});
      const b = head.value;
      stream = b && b[0] === 0x1f && b[1] === 0x8b ? rest.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream) : rest;
    }
    const reader = (stream.pipeThrough(new TextDecoderStream() as unknown as TransformStream) as ReadableStream<string>).getReader();
    let text = "";
    while (text.length < maxChars) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += chunk.value;
    }
    reader.cancel().catch(() => {});
    return { status: res.status, type, text: text.slice(0, maxChars), url: url.toString() };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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

/** Campaign parameters a feed adds to its links: a monitoring visit must not count as a Shopping click. */
const TRACKING_PARAM = /^(utm_[a-z]+|gclid|gbraid|wbraid|fbclid|msclkid|ttclid|srsltid|mc_[a-z]+|_ga|ref|source|campaign)$/i;
function withoutTracking(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) if (TRACKING_PARAM.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return raw;
  }
}

/**
 * A Google Merchant (Shopping) feed, which some stores serve as their product sitemap: RSS or Atom
 * items with a link, an availability and a price. Only in-stock, priced items are kept.
 */
export function merchantFeedProducts(xml: string, max = 200): string[] {
  if (!/xmlns:g=|<g:id>/i.test(xml.slice(0, 5_000))) return [];
  const field = (item: string, name: string) =>
    new RegExp(`<${name}>\\s*(?:<!\\[CDATA\\[)?\\s*([^<\\]]+)`, "i").exec(item)?.[1]?.trim() ?? null;
  const out: string[] = [];
  for (const m of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const item = m[0];
    const link = field(item, "link") ?? field(item, "g:link") ?? /<link\b[^>]*\bhref="([^"]+)"/i.exec(item)?.[1] ?? null;
    if (!link) continue;
    // "in stock", "in_stock", or schema.org's "InStock".
    const availability = (field(item, "g:availability") ?? "in stock").toLowerCase().replace(/^https?:\/\/schema\.org\//, "").replace(/[_-]/g, " ");
    if (!/^in ?stock$/.test(availability)) continue;
    const price = field(item, "g:sale_price") ?? field(item, "g:price");
    if (price !== null && !(Number.parseFloat(price.replace(/[^\d.,]/g, "").replace(",", ".")) > 0)) continue;
    out.push(withoutTracking(decodeXml(link)));
    if (out.length >= max) break;
  }
  return [...new Set(out)];
}
// Whole words only: "sitemap" itself contains "item".
const PRODUCT_SITEMAP = /(^|[^a-z])(products?|produkte?|produits?|productos?|prodotti|prodotto|produtos?|artikel|items?|catalog|pdp)(sitemap)?([^a-z]|$)/i;

interface SitemapEntry {
  loc: string;
  changefreq: string;
  image: boolean;
}

/** The <url> entries of a urlset, with the hints that tell products from articles. */
function sitemapEntries(xml: string): SitemapEntry[] {
  const out: SitemapEntry[] = [];
  for (const m of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
    const block = m[1]!;
    const loc = /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/i.exec(block)?.[1];
    if (!loc) continue;
    out.push({
      loc: decodeXml(loc),
      changefreq: (/<changefreq>\s*([a-z]+)/i.exec(block)?.[1] ?? "").toLowerCase(),
      image: /<image:image\b/i.test(block),
    });
  }
  return out;
}

/** Content sections, not products: blogs, recipes, guides, help and legal pages, in several languages. */
const CONTENT_PATH =
  /(^|[/-])(blogs?|news|journal|spin-the-wheel|landing(-?pages?)?|campaigns?|kampagne\w*|gewinnspiel\w*|giveaways?|competitions?|magazine?|stories|story|articles?|artikler|artikel-?uebersicht|ratgeber|guides?|vejledning(er)?|inspiration|lookbook|recipes?|rezepte?|recettes?|recetas?|ricett[ae]|opskrift(er)?|recept(en)?|press|presse|events?|careers?|jobs?|karriere|faq|help|hilfe|aide|ayuda|kundeservice|kundenservice|customer-?service|service|contact|kontakt|about|ueber-uns|om-os|terms|agb|betingelser|konkurrence\w*|privacy|datenschutz|imprint|impressum|cookies?|sitemap|spoerg-\w+|ask-\w+|expert\w*|tags?|authors?|search)([/-]|$)/i;
/** A pack size or quantity in a slug ("whey-80-900-g", "12-x-55-g", "500-ml"): almost always a product. */
const QUANTITY_SLUG = /(^|-)\d+(-x-\d+)?-?(g|kg|mg|ml|cl|l|oz|lb|cm|mm|m|pcs|pc|stk|stuck|pack|pak|caps|tabs)(-|$)/i;

/**
 * Ranks a mixed sitemap's URLs by how much they look like product pages: product-shaped paths,
 * pack sizes in the slug, product-only hints (images, an hourly change rate when other pages
 * change daily), and away from content sections with many pages.
 */
function rankSitemapEntries(entries: SitemapEntry[], hostname: string): string[] {
  const sectionSize = new Map<string, number>();
  const paths = entries.map((e) => {
    try {
      return new URL(e.loc).pathname;
    } catch {
      return "";
    }
  });
  for (const path of paths) {
    const segs = path.split("/").filter(Boolean);
    if (segs.length >= 2) sectionSize.set(segs[0]!, (sectionSize.get(segs[0]!) ?? 0) + 1);
  }
  const freqs = new Set(entries.map((e) => e.changefreq));
  const someImages = entries.some((e) => e.image) && !entries.every((e) => e.image);
  const scored: { url: string; score: number }[] = [];
  entries.forEach((e, i) => {
    const path = paths[i]!;
    const segs = path.split("/").filter(Boolean);
    if (!segs.length || NOT_A_PRODUCT.test(path) || CONTENT_PATH.test(path)) return;
    const slug = segs.at(-1)!;
    const clean = e.loc.split(/[?#]/)[0]!;
    // A year or a date at the end of a slug ("-2026", "-072026") marks a campaign page, not a SKU.
    const pathScore = productPathScore(path);
    const productLike = pathScore >= 8 || (pathScore === 4 && !/-(\d{2})?(19|20)\d{2}(\.html?)?$/.test(slug));
    let score = productLike ? pathScore : 0;
    if (QUANTITY_SLUG.test(slug)) score += 4;
    if (someImages && e.image) score += 3;
    if (freqs.size > 1 && e.changefreq === "hourly") score += 3;
    if (segs.length === 1 && (slug.match(/-/g)?.length ?? 0) >= 2) score += 2;
    if (segs.length >= 2 && (sectionSize.get(segs[0]!) ?? 0) >= 15 && pathScore < 8) score -= 3;
    if (score > 0) scored.push({ url: clean, score });
  });
  // Best tier first, spread within a tier (sitemaps are often ordered oldest first).
  const tiers = new Map<number, string[]>();
  for (const x of scored) {
    const tier = tiers.get(x.score);
    if (tier) tier.push(x.url);
    else tiers.set(x.score, [x.url]);
  }
  const out: string[] = [];
  for (const score of [...tiers.keys()].sort((a, b) => b - a)) {
    out.push(...spread([...new Set(tiers.get(score))], 8 - out.length));
    if (out.length >= 8) break;
  }
  return out;
}
const decodeXml = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** Product URLs from the store's XML sitemaps (robots.txt first, then the usual locations). */
async function sitemapProducts(page: Page, origin: string, hostname: string, budgetMs: number): Promise<string[]> {
  const until = Date.now() + budgetMs;
  // Country and language stores ("/en_US/") keep a sitemap per locale: read the one the scan
  // landed on first, and prefer its files and URLs over other locales'.
  let landedPath = "/";
  try {
    landedPath = new URL(page.url()).pathname;
  } catch {
    // about:blank
  }
  const localeSeg = /^\/([a-z]{2}(?:[-_][a-z]{2})?)(\/|$)/i.exec(landedPath)?.[1] ?? null;
  const locale = localeSeg?.toLowerCase() ?? null;
  const localeScore = (u: string) => {
    if (!locale) return 0;
    const t = u.toLowerCase().replace(/-/g, "_");
    if (t.includes(locale.replace(/-/g, "_"))) return 2;
    const lang = locale.slice(0, 2);
    return new RegExp(`(^|[/_.])${lang}([/_.]|$)`).test(t) ? 1 : 0;
  };
  const queue: string[] = localeSeg ? [`/${localeSeg}/sitemap_index.xml`, `/${localeSeg}/sitemap.xml`] : [];
  const robots = await fetchSameOrigin(page, "/robots.txt", 4_000, 200_000);
  if (robots?.status === 200) {
    for (const m of robots.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)) queue.push(m[1]!.trim());
  }
  queue.push("/sitemap.xml", "/sitemap_index.xml", "/xmlsitemap.php");
  const seen = new Set<string>();
  const productUrls: string[] = [];
  const otherEntries: SitemapEntry[] = [];
  let fetched = 0;
  while (queue.length && fetched < 6 && Date.now() < until) {
    let next: URL;
    try {
      next = new URL(queue.shift()!, origin);
    } catch {
      continue;
    }
    if (seen.has(next.toString()) || !/^https?:$/.test(next.protocol)) continue;
    seen.add(next.toString());
    fetched++;
    // The store's own files are read from its page (with the visitor's cookies); files it lists on
    // another host, such as a sitemap CDN, by the scanner itself.
    const ms = Math.min(7_000, Math.max(1_000, until - Date.now()));
    const r = next.origin === origin ? await fetchSameOrigin(page, `${next.pathname}${next.search}`, ms) : await fetchDirect(next.toString(), ms);
    if (!r || r.status !== 200) continue;
    // A product sitemap that is really a Shopping feed (Christopher Ward's redirects to one).
    const feed = /<(rss|feed)\b/i.test(r.text.slice(0, 2_000)) ? merchantFeedProducts(r.text) : [];
    if (feed.length) {
      productUrls.push(...feed);
      if (productUrls.length >= 10) break;
      continue;
    }
    if (!/<(urlset|sitemapindex)\b/i.test(r.text.slice(0, 2_000))) continue;
    const locs = [...r.text.matchAll(LOC)].map((m) => decodeXml(m[1]!));
    if (/<sitemapindex\b/i.test(r.text.slice(0, 2_000))) {
      // An index: open product sitemaps first, otherwise the first couple of children.
      // Stable sort: this locale's files first, then the store's own order.
      const children = locs.map((u, i) => ({ u, i })).sort((a, b) => localeScore(b.u) - localeScore(a.u) || a.i - b.i).map((c) => c.u);
      const products = children.filter((u) => PRODUCT_SITEMAP.test(u.split("/").pop() ?? u));
      queue.unshift(...(products.length ? products.slice(0, 2) : children.slice(0, 2)));
      continue;
    }
    if (PRODUCT_SITEMAP.test(next.pathname.split("/").pop() ?? "")) productUrls.push(...locs);
    else otherEntries.push(...sitemapEntries(r.text));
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
  // Keep the landed locale's URLs when the sitemap has any of them.
  const inLocale = (u: string) => {
    try {
      return new URL(u).pathname.split("/")[1]?.toLowerCase() === locale;
    } catch {
      return false;
    }
  };
  const preferLocale = <T>(items: T[], url: (t: T) => string) => {
    if (!locale) return items;
    const local = items.filter((t) => inLocale(url(t)));
    return local.length ? local : items;
  };
  const fromProducts = productUrls.filter((u) => sameSite(u) && !NOT_A_PRODUCT.test(u) && new URL(u).pathname.length > 1);
  if (fromProducts.length) return spread(preferLocale(fromProducts, (u) => u), 8);
  // A mixed sitemap: keep the URLs that look most like product pages.
  return rankSitemapEntries(preferLocale(otherEntries.filter((e) => sameSite(e.loc)), (e) => e.loc), hostname);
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
