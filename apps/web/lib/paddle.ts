/** Paddle Billing server API (customer portal). The checkout itself runs client-side with Paddle.js. */

function paddleApiBase(): string {
  return process.env.NEXT_PUBLIC_PADDLE_ENV === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";
}

export function isPaddlePortalConfigured(): boolean {
  return Boolean(process.env.PADDLE_API_KEY);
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
