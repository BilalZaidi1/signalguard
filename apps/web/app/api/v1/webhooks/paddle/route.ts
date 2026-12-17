import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { track } from "@/lib/analytics";
import { constantTimeEqualStrings } from "@/lib/crypto";
import { tierForPriceId } from "@/lib/paddle";
import { getSupabaseServiceClient } from "@/lib/supabase";

function billingInterval(value: string | undefined): "month" | "year" | null {
  return value === "month" || value === "year" ? value : null;
}

function verifyPaddleSignature(rawBody: string, headerValue: string | null): boolean {
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!secret || !headerValue) return false;

  const segments = Object.fromEntries(
    headerValue.split(";").map((part) => {
      const [k, v] = part.trim().split("=");
      return [k, v];
    })
  ) as { ts?: string; h1?: string };

  if (!segments.ts || !segments.h1) return false;

  const tsNum = Number(segments.ts);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }

  const expectedH1 = crypto
    .createHmac("sha256", secret)
    .update(`${segments.ts}:${rawBody}`)
    .digest("hex");

  return constantTimeEqualStrings(segments.h1, expectedH1);
}

/**
 * Pauses what the plan no longer covers (domains over the limit, their journeys, journeys over the
 * active-journey limit, status pages below Agency) and resumes what a downgrade paused once the
 * plan covers it again. Nothing is deleted. Runs as one database transaction.
 */
async function applyPlanEntitlements(workspaceId: string) {
  const { data, error } = await getSupabaseServiceClient().rpc("apply_plan_entitlements", { p_workspace_id: workspaceId });
  if (error) console.error("[paddle] apply_plan_entitlements failed", { workspaceId, error: error.message });
  else console.info("[paddle] plan entitlements applied", { workspaceId, ...(data as Record<string, unknown> | null) });
}

interface PaddleEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  data: {
    id?: string;
    customer_id?: string;
    status?: string;
    custom_data?: { workspace_id?: string };
    billing_cycle?: { interval?: string; frequency?: number };
    items?: Array<{ price?: { id?: string; billing_cycle?: { interval?: string } } }>;
  };
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("paddle-signature");

  if (!verifyPaddleSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid Paddle signature" }, { status: 401 });
  }

  let event: PaddleEvent;
  try {
    event = JSON.parse(rawBody) as PaddleEvent;
  } catch {
    return NextResponse.json({ error: "Malformed JSON" }, { status: 400 });
  }

  const supabase = getSupabaseServiceClient();

  // 1. Idempotency check
  const { data: alreadySeen } = await supabase
    .from("paddle_events_processed")
    .select("event_id")
    .eq("event_id", event.event_id)
    .maybeSingle();

  if (alreadySeen) {
    return NextResponse.json({ received: true, duplicate: true }, { status: 200 });
  }

  // Record event immediately to prevent concurrent race processing
  await supabase.from("paddle_events_processed").insert({
    event_id: event.event_id,
    event_type: event.event_type,
    occurred_at: event.occurred_at,
  });

  // 2. Resolve workspace via custom_data.workspace_id or paddle_subscription_id
  const customWorkspaceId = event.data.custom_data?.workspace_id;
  const subId = event.data.id;
  const customerId = event.data.customer_id;

  const workspaceQuery = customWorkspaceId
    ? supabase
        .from("workspaces")
        .select("id, plan_tier, billing_status, billing_updated_at, past_due_since")
        .eq("id", customWorkspaceId)
        .maybeSingle()
    : supabase
        .from("workspaces")
        .select("id, plan_tier, billing_status, billing_updated_at, past_due_since")
        .eq("paddle_subscription_id", subId ?? "")
        .maybeSingle();

  const { data: workspace } = await workspaceQuery;
  if (!workspace) {
    return NextResponse.json({ received: true, ignored: "workspace_not_found" }, { status: 200 });
  }

  // 3. Out-of-order stale event protection (FSD EC-08)
  const incomingMs = new Date(event.occurred_at).getTime();
  const currentMs = new Date(workspace.billing_updated_at).getTime();
  if (Number.isFinite(incomingMs) && incomingMs < currentMs) {
    return NextResponse.json({ received: true, ignored_stale: true }, { status: 200 });
  }

  const primaryPriceId = event.data.items?.[0]?.price?.id;
  const interval = billingInterval(event.data.billing_cycle?.interval ?? event.data.items?.[0]?.price?.billing_cycle?.interval);
  const status = event.data.status;

  const cancelOrPause = async (billingStatus: "canceled" | "paused") => {
    await supabase
      .from("workspaces")
      .update({
        plan_tier: "free",
        billing_status: billingStatus,
        billing_interval: null,
        past_due_since: null,
        billing_updated_at: event.occurred_at,
        updated_at: new Date().toISOString(),
      })
      .eq("id", workspace.id);
    await applyPlanEntitlements(workspace.id);
  };

  // 4. Lifecycle transitions
  switch (event.event_type) {
    case "subscription.created":
    case "subscription.activated":
    case "subscription.updated": {
      // An update can carry the end state itself; the matching canceled/paused event may arrive later or not at all.
      if (status === "canceled" || status === "paused") {
        await cancelOrPause(status);
        break;
      }

      const resolvedTier = tierForPriceId(primaryPriceId);
      if (!resolvedTier) {
        // Never downgrade a paying customer because a price is missing from PADDLE_PRICE_IDS_*.
        // Forget the event and answer 503 so Paddle retries it once the configuration is fixed.
        console.error("[paddle] unknown price on subscription event", { event_id: event.event_id, price_id: primaryPriceId });
        await supabase.from("paddle_events_processed").delete().eq("event_id", event.event_id);
        return NextResponse.json({ error: "Unknown price" }, { status: 503 });
      }

      // Paddle keeps sending subscription.updated during dunning: keep the failed-payment clock running.
      const pastDue = status === "past_due";
      await supabase
        .from("workspaces")
        .update({
          plan_tier: resolvedTier,
          billing_status: pastDue ? "past_due" : "active",
          past_due_since: pastDue ? (workspace.past_due_since ?? event.occurred_at) : null,
          billing_interval: interval,
          paddle_customer_id: customerId ?? undefined,
          paddle_subscription_id: subId ?? undefined,
          billing_updated_at: event.occurred_at,
          updated_at: new Date().toISOString(),
        })
        .eq("id", workspace.id);

      await applyPlanEntitlements(workspace.id);
      if (event.event_type === "subscription.created") {
        await track("paddle_checkout_completed", { workspaceId: workspace.id, properties: { plan: resolvedTier, interval } });
      }
      break;
    }

    case "subscription.past_due": {
      await supabase
        .from("workspaces")
        .update({
          billing_status: "past_due",
          past_due_since: workspace.past_due_since ?? event.occurred_at,
          billing_updated_at: event.occurred_at,
          updated_at: new Date().toISOString(),
        })
        .eq("id", workspace.id);
      break;
    }

    case "subscription.canceled":
    case "subscription.paused": {
      await cancelOrPause(event.event_type === "subscription.paused" ? "paused" : "canceled");
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
