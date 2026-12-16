/** Plan copy shared by the homepage pricing and the billing page. Safe to import from client components. */
import { PLAN_LIMITS, type PlanTier } from "@signalguard/core";

export type PaidTier = Exclude<PlanTier, "free">;
export type BillingInterval = "month" | "year";

export const PAID_TIERS: PaidTier[] = ["site", "agency", "scale"];

export const PLAN_BLURBS: Record<PaidTier, string> = {
  site: "One store, daily checkout monitoring.",
  agency: "Client fleet, status pages, deploy webhooks.",
  scale: "Large portfolios and frequent schedules.",
};

export function planFeatures(tier: PaidTier): string[] {
  const p = PLAN_LIMITS[tier];
  return [
    `${p.domains} monitored domain${p.domains === 1 ? "" : "s"}`,
    `${p.activeJourneys} active checkout journeys`,
    p.seats === 1 ? "1 seat" : `${p.seats} team seats`,
    "Slack and email alerts, Monday digest",
    ...(p.statusPages ? ["Client status pages with your logo"] : []),
    ...(p.deployWebhooks ? ["Re-verify on every deploy"] : []),
  ];
}

export function planPrice(tier: PaidTier, interval: BillingInterval): number {
  const p = PLAN_LIMITS[tier];
  return interval === "year" ? p.priceUsdAnnual : p.priceUsdMonthly;
}

/** What paying yearly saves against twelve monthly payments. */
export function annualSaving(tier: PaidTier): number {
  const p = PLAN_LIMITS[tier];
  return p.priceUsdMonthly * 12 - p.priceUsdAnnual;
}

/** "$32.50": the yearly price spread over twelve months. */
export function monthlyEquivalent(tier: PaidTier): string {
  const cents = Math.round((PLAN_LIMITS[tier].priceUsdAnnual * 100) / 12);
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

export const INTERVAL_LABELS: Record<BillingInterval, string> = { month: "monthly", year: "yearly" };
