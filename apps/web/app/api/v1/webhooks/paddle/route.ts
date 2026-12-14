import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { constantTimeEqualStrings } from "@/lib/crypto";
import { getSupabaseServiceClient } from "@/lib/supabase";

type PlanTier = "free" | "site" | "agency" | "scale";

const TIER_DOMAIN_LIMITS: Record<PlanTier, number> = {
  free: 0,
  site: 1,
  agency: 10,
  scale: 30,
};

function mapPaddlePriceIdToTier(priceId: string | undefined): PlanTier {
  if (!priceId) return "free";
  const scaleIds = (process.env.PADDLE_PRICE_IDS_SCALE || "").split(",");
  const agencyIds = (process.env.PADDLE_PRICE_IDS_AGENCY || "").split(",");
  const siteIds = (process.env.PADDLE_PRICE_IDS_SITE || "").split(",");

  if (scaleIds.includes(priceId)) return "scale";
  if (agencyIds.includes(priceId)) return "agency";
  if (siteIds.includes(priceId)) return "site";
  return "free";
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

async function applyDomainEntitlementSoftLock(workspaceId: string, newTier: PlanTier) {
  const supabase = getSupabaseServiceClient();
  const limit = TIER_DOMAIN_LIMITS[newTier];

  const { data: domains } = await supabase
    .from("domains")
    .select("id, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: true });

  if (!domains || domains.length === 0) return;

  // Keep oldest active domains up to tier limit; non-destructively pause excess domains
  const activeIds = domains.slice(0, limit).map((d) => d.id);
  const pausedIds = domains.slice(limit).map((d) => d.id);

  if (activeIds.length > 0) {
    await supabase
      .from("domains")
      .update({ is_paused_by_plan: false })
      .in("id", activeIds);
  }

  if (pausedIds.length > 0) {
    await supabase
      .from("domains")
      .update({
        is_paused_by_plan: true,
        ...(newTier === "free" || newTier === "site" ? { public_status_enabled: false } : {}),
      })
      .in("id", pausedIds);

    await supabase
      .from("journeys")
      .update({ is_active: false })
      .in("domain_id", pausedIds);
  }

  // Disable agency-only public status pages if downgraded below Agency
  if (newTier === "free" || newTier === "site") {
    await supabase
      .from("domains")
      .update({ public_status_enabled: false })
      .eq("workspace_id", workspaceId);
  }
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
    items?: Array<{ price?: { id?: string } }>;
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
  const resolvedTier = mapPaddlePriceIdToTier(primaryPriceId);

  // 4. Lifecycle transitions
  switch (event.event_type) {
    case "subscription.created":
    case "subscription.activated":
    case "subscription.updated": {
      await supabase
        .from("workspaces")
        .update({
          plan_tier: resolvedTier,
          billing_status: "active",
          past_due_since: null,
          paddle_customer_id: customerId ?? undefined,
          paddle_subscription_id: subId ?? undefined,
          billing_updated_at: event.occurred_at,
          updated_at: new Date().toISOString(),
        })
        .eq("id", workspace.id);

      await applyDomainEntitlementSoftLock(workspace.id, resolvedTier);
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
      await supabase
        .from("workspaces")
        .update({
          plan_tier: "free",
          billing_status: event.event_type === "subscription.paused" ? "paused" : "canceled",
          past_due_since: null,
          billing_updated_at: event.occurred_at,
          updated_at: new Date().toISOString(),
        })
        .eq("id", workspace.id);

      await applyDomainEntitlementSoftLock(workspace.id, "free");
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
