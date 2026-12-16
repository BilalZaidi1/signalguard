import { PLAN_LIMITS } from "@signalguard/core";
import { openBillingPortal } from "@/app/dashboard/actions";
import { PlanPicker } from "@/components/dashboard/PlanPicker";
import { checkoutPriceIds, isPaddlePortalConfigured } from "@/lib/paddle";
import { INTERVAL_LABELS } from "@/lib/plan-features";
import { Card, PageHeader, Sheet, primaryButton } from "@/components/dashboard/ui";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { getWorkspaceContext } from "@/lib/workspace";

const PORTAL_MESSAGES: Record<string, string> = {
  denied: "Your role can't manage billing. Ask the workspace owner or someone with billing access.",
  none: "There's no subscription on this workspace yet.",
  error: "Paddle's billing portal couldn't be opened. Try again in a minute.",
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ upgraded?: string; portal?: string }> }) {
  const { upgraded, portal } = await searchParams;
  const ctx = await getWorkspaceContext();
  const { user, workspace } = ctx;
  const canManageBilling = ctx.can("billing.manage");
  const current = PLAN_LIMITS[workspace.plan_tier];

  const service = getSupabaseServiceClient();
  const [{ data: billing }, { count: domainCount }, { count: memberCount }] = await Promise.all([
    service.from("workspaces").select("paddle_subscription_id").eq("id", workspace.id).single(),
    service.from("domains").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id),
    service.from("workspace_members").select("user_id", { count: "exact", head: true }).eq("workspace_id", workspace.id),
  ]);
  const subscribed = Boolean(billing?.paddle_subscription_id) && (workspace.billing_status === "active" || workspace.billing_status === "past_due");
  const portalReady = isPaddlePortalConfigured();

  return (
    <div>
      <PageHeader
        title="Billing"
        subtitle={
          <>
            Current plan: <span className="font-semibold text-ink-primary">{current.label}</span>
            {subscribed && `, billed ${INTERVAL_LABELS[workspace.billing_interval ?? "month"]}`} · status {workspace.billing_status.replace("_", " ")}
          </>
        }
      />
      {upgraded && (
        <p className="mb-6 rounded-[18px] bg-status-healthy-bg px-4 py-3 text-[13px] text-status-healthy">
          Payment received. Your plan updates as soon as Paddle confirms it, usually within a minute.
        </p>
      )}
      {workspace.billing_status === "past_due" && (
        <p className="mb-6 rounded-[18px] bg-status-critical-bg px-4 py-3 text-[13px] text-status-critical">
          Your last payment failed. Monitoring pauses 72 hours after the failure unless the card is updated in Paddle.
        </p>
      )}
      {portal && PORTAL_MESSAGES[portal] && (
        <p className="mb-6 rounded-[18px] bg-status-warning-bg px-4 py-3 text-[13px] text-status-warning">{PORTAL_MESSAGES[portal]}</p>
      )}
      <Sheet className="space-y-3">
        {workspace.paddle_customer_id && (
          <Card title="Your subscription">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-xl text-[14px] text-ink-secondary">
                {portalReady
                  ? "Update your card, download invoices or cancel in Paddle's secure customer portal. To change plans, pick one below."
                  : "To update your card, download invoices or cancel, use the “Manage subscription” link in your Paddle receipt email."}
              </p>
              {portalReady && canManageBilling && (
                <form action={openBillingPortal}>
                  <button className={primaryButton}>Manage subscription</button>
                </form>
              )}
            </div>
          </Card>
        )}
        <PlanPicker
          currentTier={workspace.plan_tier}
          currentInterval={workspace.billing_interval}
          subscribed={subscribed}
          pastDue={workspace.billing_status === "past_due"}
          canManageBilling={canManageBilling}
          canChangePlan={portalReady}
          prices={checkoutPriceIds()}
          workspaceId={workspace.id}
          email={user.email ?? ""}
          usage={{ domains: domainCount ?? 0, members: memberCount ?? 1 }}
        />
      </Sheet>
      <p className="mt-4 px-1 text-[13px] text-ink-tertiary">
        Payments are handled by Paddle, our merchant of record. Taxes are calculated at checkout. See the{" "}
        <a className="underline hover:text-ink-primary" href="/terms">
          Terms
        </a>{" "}
        and{" "}
        <a className="underline hover:text-ink-primary" href="/refunds">
          Refund policy
        </a>
        .
      </p>
    </div>
  );
}
