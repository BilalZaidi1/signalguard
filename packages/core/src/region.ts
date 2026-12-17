/**
 * Where a store most likely sells. SignalGuard scores every site against EU/UK consent rules
 * (prior consent for non-essential tags under GDPR, ePrivacy and PECR), so for a store that
 * looks like it sells elsewhere the report says what the score means instead of just alarming.
 */
export type StoreRegion = "eu" | "non_eu" | "unknown";

export interface StoreRegionInference {
  region: StoreRegion;
  /** ISO 3166 country code the domain names, e.g. "PK"; null for generic domains. */
  country: string | null;
  /** What the guess rests on, in words, e.g. ".pk domain" or "prices in USD". */
  basis: string | null;
}

/** EU and EEA member country domains, plus the UK: prior consent is required for non-essential tags. */
const EU_UK_TLDS: Record<string, string | null> = {
  at: "AT", be: "BE", bg: "BG", hr: "HR", cy: "CY", cz: "CZ", dk: "DK", ee: "EE", fi: "FI", fr: "FR",
  de: "DE", gr: "GR", hu: "HU", ie: "IE", it: "IT", lv: "LV", lt: "LT", lu: "LU", mt: "MT", nl: "NL",
  pl: "PL", pt: "PT", ro: "RO", sk: "SK", si: "SI", es: "ES", se: "SE", is: "IS", li: "LI", no: "NO",
  uk: "GB", eu: null,
};

/** Country-code domains used worldwide as generic ones: they say nothing about where a store sells. */
const GENERIC_CCTLDS = new Set(["co", "io", "ai", "me", "tv", "fm", "ly", "gg", "to", "cc", "ws", "la", "sh", "so", "ac", "vc", "gl", "im"]);

const EU_UK_CURRENCIES = new Set(["EUR", "GBP", "SEK", "DKK", "PLN", "CZK", "HUF", "RON", "BGN", "NOK", "ISK"]);

export function inferStoreRegion(input: { hostname: string; currencies?: Array<string | null | undefined> }): StoreRegionInference {
  const host = input.hostname.trim().toLowerCase().replace(/\.+$/, "");
  const tld = host.split(".").pop() ?? "";

  if (tld in EU_UK_TLDS) return { region: "eu", country: EU_UK_TLDS[tld] ?? null, basis: `.${tld} domain` };
  if (/^[a-z]{2}$/.test(tld) && !GENERIC_CCTLDS.has(tld)) {
    return { region: "non_eu", country: tld.toUpperCase(), basis: `.${tld} domain` };
  }

  const currencies = [...new Set((input.currencies ?? []).map((c) => (c ?? "").trim().toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c)))];
  const euCurrency = currencies.find((c) => EU_UK_CURRENCIES.has(c));
  if (euCurrency) return { region: "eu", country: null, basis: `prices in ${euCurrency}` };
  if (currencies.length > 0) return { region: "non_eu", country: null, basis: `prices in ${currencies.slice(0, 2).join(" and ")}` };
  return { region: "unknown", country: null, basis: null };
}
