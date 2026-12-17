export type PlanTier = "free" | "site" | "agency" | "scale";

export interface PlanLimits {
  label: string;
  priceUsdMonthly: number;
  /** Billed once a year: 10 months' price, so two months free. */
  priceUsdAnnual: number;
  domains: number;
  activeJourneys: number;
  /** Workspace members, owner included. */
  seats: number;
  deployWebhooks: boolean;
  /** Client status pages and the agency logo on them and in the digest. */
  statusPages: boolean;
}

/** Must stay in sync with public.plan_limit() in supabase/migrations/0007_teams_branding_trends.sql. */
export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: { label: "Free", priceUsdMonthly: 0, priceUsdAnnual: 0, domains: 0, activeJourneys: 0, seats: 1, deployWebhooks: false, statusPages: false },
  site: { label: "Site", priceUsdMonthly: 39, priceUsdAnnual: 390, domains: 1, activeJourneys: 3, seats: 1, deployWebhooks: false, statusPages: false },
  agency: { label: "Agency", priceUsdMonthly: 99, priceUsdAnnual: 990, domains: 10, activeJourneys: 30, seats: 5, deployWebhooks: true, statusPages: true },
  scale: { label: "Scale", priceUsdMonthly: 199, priceUsdAnnual: 1990, domains: 30, activeJourneys: 100, seats: 15, deployWebhooks: true, statusPages: true },
};

/** Normalise user input like "https://Shop.Example.com/path" to "shop.example.com". Returns null if invalid. */
export function normalizeHostname(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  let host: string;
  try {
    host = new URL(raw.includes("://") ? raw : `https://${raw}`).hostname;
  } catch {
    return null;
  }
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
  return host;
}

// Second-level labels that sit under a two-letter country code as part of the public suffix
// ("com.pk", "co.uk", "com.au"), so "shop.brand.com.pk" belongs to "brand.com.pk".
const COUNTRY_SECOND_LEVEL = new Set(["co", "com", "net", "org", "gov", "edu", "ac", "or", "ne", "go", "gob", "gv", "ltd", "plc", "sch", "nic", "mil", "info", "biz", "web", "ind", "firm", "gen"]);
// Shared hosting suffixes where each subdomain is a different owner's site.
const SHARED_HOST_SUFFIXES = [
  "myshopify.com", "shopifypreview.com", "wixsite.com", "squarespace.com", "bigcartel.com", "mybigcommerce.com",
  "vercel.app", "netlify.app", "pages.dev", "workers.dev", "github.io", "herokuapp.com", "web.app", "firebaseapp.com",
  "azurewebsites.net", "cloudfront.net", "appspot.com", "wordpress.com", "blogspot.com", "webflow.io", "square.site",
];

/**
 * The registrable part of a hostname, approximated without the full public suffix list:
 * "us.khaadi.com" → "khaadi.com", "shop.brand.com.pk" → "brand.com.pk", "a.myshopify.com" → "a.myshopify.com".
 */
export function registrableDomain(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const shared = SHARED_HOST_SUFFIXES.find((s) => host.endsWith(`.${s}`));
  const labels = host.split(".").filter(Boolean);
  if (shared) return labels.slice(-(shared.split(".").length + 1)).join(".");
  if (labels.length <= 2) return labels.join(".");
  const tld = labels[labels.length - 1]!;
  const second = labels[labels.length - 2]!;
  return labels.slice(tld.length === 2 && COUNTRY_SECOND_LEVEL.has(second) ? -3 : -2).join(".");
}

/** True when two hostnames belong to the same registrable domain (us.khaadi.com and pk.khaadi.com). */
export function sameRegistrableDomain(a: string, b: string): boolean {
  return registrableDomain(a) === registrableDomain(b);
}

export type DiffLine = { kind: "same" | "added" | "removed"; text: string };

/** Line-level LCS diff, for before/after JSON payload views. Inputs are capped to keep it O(n·m)-safe. */
export function diffLines(before: string, after: string, maxLines = 800): DiffLine[] {
  const a = before.split("\n").slice(0, maxLines);
  const b = after.split("\n").slice(0, maxLines);
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ kind: "removed", text: a[i++]! });
    } else {
      out.push({ kind: "added", text: b[j++]! });
    }
  }
  while (i < a.length) out.push({ kind: "removed", text: a[i++]! });
  while (j < b.length) out.push({ kind: "added", text: b[j++]! });
  return out;
}

/** The desktop Chrome User-Agent every SignalGuard browser presents unless a domain sets its own. */
export const DEFAULT_BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** Header that firewalls can allowlist; its value is a per-domain secret. */
export const ALLOWLIST_HEADER_NAME = "X-SignalGuard-Key";

/** Standard UA plus an identifying token, so the browser still renders like Chrome but is recognisable in WAF rules. */
export function allowlistUserAgent(token: string): string {
  return `${DEFAULT_BROWSER_USER_AGENT} SignalGuardMonitor/1.0 (id:${token})`;
}
