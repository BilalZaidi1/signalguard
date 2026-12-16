import { PLAN_LIMITS, type PlanTier } from "@signalguard/core";
import { openBillingPortal } from "@/app/dashboard/actions";
import { PaddleCheckoutButton } from "@/components/dashboard/PaddleCheckout";
import { isPaddlePortalConfigured } from "@/lib/paddle";
import { Card, PageHeader, Sheet, primaryButton } from "@/components/dashboard/ui";
import { getWorkspaceContext } from "@/lib/workspace";

const TILE: Record<Exclude<PlanTier, "free">, string> = { site: "bg-mustard", agency: "bg-sky", scale: "bg-violet" };

const PAID: { tier: Exclude<PlanTier, "free">; priceEnv: string | undefined; blurb: string }[] = [
  { tier: "site", priceEnv: process.env.NEXT_PUBLIC_PADDLE_PRICE_SITE, blurb: "One store, daily checkout monitoring." },
  { tier: "agency", priceEnv: process.env.NEXT_PUBLIC_PADDLE_PRICE_AGENCY, blurb: "Client fleet, status pages, deploy webhooks." },
  { tier: "scale", priceEnv: process.env.NEXT_PUBLIC_PADDLE_PRICE_SCALE, blurb: "Large portfolios and frequent schedules." },
];

const PORTAL_MESSAGES: Record<string, string> = {
  owner: "Only the workspace owner can manage billing.",
  none: "There's no subscription on this workspace yet.",
  error: "Paddle's billing portal couldn't be opened. Try again in a minute.",
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ upgraded?: string; portal?: string }> }) {
  const { upgraded, portal } = await searchParams;
  const { user, workspace, isOwner } = await getWorkspaceContext();
  const current = PLAN_LIMITS[workspace.plan_tier];

  return (
    <div>
      <PageHeader title="Billing" subtitle={<>Current plan: <span className="font-semibold text-ink-primary">{current.label}</span> · status {workspace.billing_status.replace("_", " ")}</>} />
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
              {isPaddlePortalConfigured()
                ? "Update your card, download invoices, switch plans or cancel in Paddle's secure customer portal."
                : "To update your card, download invoices or cancel, use the “Manage subscription” link in your Paddle receipt email."}
            </p>
            {isPaddlePortalConfigured() && isOwner && (
              <form action={openBillingPortal}>
                <button className={primaryButton}>Manage subscription</button>
              </form>
            )}
          </div>
        </Card>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {PAID.map(({ tier, priceEnv, blurb }) => {
          const p = PLAN_LIMITS[tier];
          const isCurrent = workspace.plan_tier === tier;
          return (
            <div key={tier} className={`flex flex-col rounded-[var(--radius-tile)] bg-surface p-2 ${isCurrent ? "ring-2 ring-forest" : ""}`}>
              <div className={`rounded-[18px] p-5 text-white ${TILE[tier]}`}>
                <p className="flex items-center justify-between text-[16px] font-semibold">
                  {p.label}
                  {isCurrent && <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] text-ink-primary">Current</span>}
                </p>
                <p className="mt-5 text-[36px] leading-none font-semibold tracking-tight">${p.priceUsdMonthly}<span className="text-[14px] font-normal text-white/80">/month</span></p>
                <p className="mt-2 text-[13px] text-white/85">{blurb}</p>
              </div>
              <ul className="mt-4 mb-6 space-y-2 px-3 text-[14px] text-ink-secondary">
                <li>{p.domains} monitored domain{p.domains === 1 ? "" : "s"}</li>
                <li>{p.activeJourneys} active journeys</li>
                <li>Slack + email alerts, Monday digest</li>
                {p.statusPages && <li>Branded client status pages</li>}
                {p.deployWebhooks && <li>Re-verify on every deploy</li>}
              </ul>
              <div className="mt-auto px-3 pb-3">
                {isCurrent ? (
                  <p className="text-center text-[13px] font-medium text-ink-tertiary">Current plan</p>
                ) : isOwner ? (
                  <PaddleCheckoutButton priceId={priceEnv} workspaceId={workspace.id} email={user.email ?? ""} label={`Choose ${p.label}`} />
                ) : (
                  <p className="text-center text-[12px] text-ink-tertiary">Ask the workspace owner to upgrade.</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      </Sheet>
      <p className="mt-4 px-1 text-[13px] text-ink-tertiary">
        Payments are handled by Paddle, our merchant of record. Taxes are calculated at checkout. See the <a className="underline hover:text-ink-primary" href="/terms">Terms</a> and <a className="underline hover:text-ink-primary" href="/refunds">Refund policy</a>.
      </p>
    </div>
  );
}
