import { getSupabaseServiceClient } from "@/lib/supabase";

/**
 * First-party product analytics: the PRD funnel, recorded server-side in our own database.
 * No cookies, no third parties and no user IDs. Read with `select * from private.product_funnel_weekly`.
 */
export type ProductEvent =
  | "public_audit_completed"
  | "report_claimed"
  | "workspace_created"
  | "domain_added"
  | "journey_baseline_locked"
  | "paddle_checkout_completed";

type Properties = Record<string, string | number | boolean | null>;

/** Records one event. Never throws and never blocks the action for long: analytics must not break the product. */
export async function track(event: ProductEvent, input: { workspaceId?: string | null; properties?: Properties } = {}): Promise<void> {
  if (process.env.PRODUCT_ANALYTICS === "off") return;
  try {
    const { error } = await getSupabaseServiceClient()
      .from("product_events")
      .insert({ event, workspace_id: input.workspaceId ?? null, properties: input.properties ?? {} });
    if (error) console.warn("[analytics] not recorded", event, error.message);
  } catch {
    // Analytics is best-effort.
  }
}
