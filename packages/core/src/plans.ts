export type PlanTier = "free" | "site" | "agency" | "scale";

export interface PlanLimits {
  label: string;
  priceUsdMonthly: number;
  domains: number;
  activeJourneys: number;
  deployWebhooks: boolean;
  statusPages: boolean;
}

/** Must stay in sync with public.plan_limit() in supabase/migrations/0003_dashboard_security.sql. */
export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: { label: "Free", priceUsdMonthly: 0, domains: 0, activeJourneys: 0, deployWebhooks: false, statusPages: false },
  site: { label: "Site", priceUsdMonthly: 39, domains: 1, activeJourneys: 3, deployWebhooks: false, statusPages: false },
  agency: { label: "Agency", priceUsdMonthly: 99, domains: 10, activeJourneys: 30, deployWebhooks: true, statusPages: true },
  scale: { label: "Scale", priceUsdMonthly: 199, domains: 30, activeJourneys: 100, deployWebhooks: true, statusPages: true },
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
