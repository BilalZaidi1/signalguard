/** Paddle Billing server API: customer portal and plan changes. The checkout itself runs client-side with Paddle.js. */
import type { BillingInterval, PaidTier } from "@/lib/plan-features";

function paddleApiBase(): string {
  if (process.env.PADDLE_API_BASE_URL) return process.env.PADDLE_API_BASE_URL.replace(/\/+$/, "");
  return process.env.NEXT_PUBLIC_PADDLE_ENV === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";
}

export function isPaddlePortalConfigured(): boolean {
  return Boolean(process.env.PADDLE_API_KEY);
}

/** Maps a Paddle price to a plan using PADDLE_PRICE_IDS_* (comma-separated: monthly and annual). Null if unknown. */
export function tierForPriceId(priceId: string | null | undefined): PaidTier | null {
  if (!priceId) return null;
  const lists: [PaidTier, string | undefined][] = [
    ["scale", process.env.PADDLE_PRICE_IDS_SCALE],
    ["agency", process.env.PADDLE_PRICE_IDS_AGENCY],
    ["site", process.env.PADDLE_PRICE_IDS_SITE],
  ];
  for (const [tier, list] of lists) {
    if ((list ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(priceId)) return tier;
  }
  return null;
}

/** The checkout price for each plan and billing interval, from the public env vars. */
export function checkoutPriceIds(): Record<PaidTier, Partial<Record<BillingInterval, string>>> {
  return {
    site: { month: process.env.NEXT_PUBLIC_PADDLE_PRICE_SITE || undefined, year: process.env.NEXT_PUBLIC_PADDLE_PRICE_SITE_ANNUAL || undefined },
    agency: { month: process.env.NEXT_PUBLIC_PADDLE_PRICE_AGENCY || undefined, year: process.env.NEXT_PUBLIC_PADDLE_PRICE_AGENCY_ANNUAL || undefined },
    scale: { month: process.env.NEXT_PUBLIC_PADDLE_PRICE_SCALE || undefined, year: process.env.NEXT_PUBLIC_PADDLE_PRICE_SCALE_ANNUAL || undefined },
  };
}

/**
 * Creates an authenticated customer-portal session (update card, invoices, cancel).
 * Returns the portal overview URL, or null when Paddle refuses or is unreachable.
 */
export async function createPaddlePortalUrl(customerId: string, subscriptionId?: string | null): Promise<string | null> {
  const apiKey = process.env.PADDLE_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch(`${paddleApiBase()}/customers/${encodeURIComponent(customerId)}/portal-sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(subscriptionId ? { subscription_ids: [subscriptionId] } : {}),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[paddle] portal session failed", res.status, (await res.text().catch(() => "")).slice(0, 300));
      return null;
    }
    const body = (await res.json()) as { data?: { urls?: { general?: { overview?: string } } } };
    return body.data?.urls?.general?.overview ?? null;
  } catch (err) {
    console.error("[paddle] portal session error", err);
    return null;
  }
}

/**
 * Moves an existing subscription to another price (plan or billing interval) instead of opening a
 * second checkout, which would bill the customer twice. Paddle charges or credits the difference now;
 * the subscription.updated webhook then updates the workspace.
 */
export async function changeSubscriptionPrice(subscriptionId: string, priceId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const apiKey = process.env.PADDLE_API_KEY;
  if (!apiKey) return { ok: false, message: "Plan changes aren't available on this deployment yet." };
  try {
    const res = await fetch(`${paddleApiBase()}/subscriptions/${encodeURIComponent(subscriptionId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ items: [{ price_id: priceId, quantity: 1 }], proration_billing_mode: "prorated_immediately" }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; detail?: string } } | null;
    console.error("[paddle] subscription update failed", res.status, body?.error?.code, body?.error?.detail);
    if (body?.error?.code === "subscription_locked_pending_changes" || body?.error?.code === "subscription_update_when_past_due") {
      return { ok: false, message: "Paddle can't change this subscription right now. Settle any pending payment or scheduled change first." };
    }
    return { ok: false, message: "Paddle didn't accept the plan change. Try again, or contact support." };
  } catch (err) {
    console.error("[paddle] subscription update error", err);
    return { ok: false, message: "Couldn't reach Paddle. Try again in a minute." };
  }
}
