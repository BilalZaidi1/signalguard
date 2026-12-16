import { PLAN_LIMITS, type PlanTier } from "@signalguard/core";
import { PaddleCheckoutButton } from "@/components/dashboard/PaddleCheckout";
import { PageHeader } from "@/components/dashboard/ui";
import { getWorkspaceContext } from "@/lib/workspace";

const PAID: { tier: Exclude<PlanTier, "free">; priceEnv: string | undefined; blurb: string }[] = [
  { tier: "site", priceEnv: process.env.NEXT_PUBLIC_PADDLE_PRICE_SITE, blurb: "One store, daily checkout monitoring." },
  { tier: "agency", priceEnv: process.env.NEXT_PUBLIC_PADDLE_PRICE_AGENCY, blurb: "Client fleet, status pages, deploy webhooks." },
  { tier: "scale", priceEnv: process.env.NEXT_PUBLIC_PADDLE_PRICE_SCALE, blurb: "Large portfolios and frequent schedules." },
];

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ upgraded?: string }> }) {
  const { upgraded } = await searchParams;
  const { user, workspace, isOwner } = await getWorkspaceContext();
  const current = PLAN_LIMITS[workspace.plan_tier];

  return (
    <div className="max-w-5xl">
      <PageHeader title="Billing" subtitle={<>Current plan: <span className="font-semibold text-ink-primary">{current.label}</span> · status {workspace.billing_status.replace("_", " ")}</>} />
      {upgraded && (
        <p className="mb-6 rounded-[6px] border border-emerald-200 bg-status-healthy-bg px-4 py-3 text-[13px] text-status-healthy">
          Payment received. Your plan updates as soon as Paddle confirms it, usually within a minute.
        </p>
      )}
      {workspace.billing_status === "past_due" && (
        <p className="mb-6 rounded-[6px] border border-red-200 bg-status-critical-bg px-4 py-3 text-[13px] text-status-critical">
          Your last payment failed. Monitoring pauses 72 hours after the failure unless the card is updated in Paddle.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {PAID.map(({ tier, priceEnv, blurb }) => {
          const p = PLAN_LIMITS[tier];
          const isCurrent = workspace.plan_tier === tier;
          return (
            <div key={tier} className={`flex flex-col rounded-[8px] border bg-surface p-5 ${isCurrent ? "border-ink-primary" : "border-border-hairline"}`}>
              <p className="text-[13px] font-semibold text-ink-primary">{p.label}</p>
              <p className="mt-2 text-[28px] font-semibold tracking-tight">${p.priceUsdMonthly}<span className="text-[13px] font-normal text-ink-tertiary">/month</span></p>
              <p className="mt-1 text-[13px] text-ink-secondary">{blurb}</p>
              <ul className="mt-4 mb-6 space-y-1.5 text-[13px] text-ink-secondary">
                <li>{p.domains} monitored domain{p.domains === 1 ? "" : "s"}</li>
                <li>{p.activeJourneys} active journeys</li>
                <li>Slack + email alerts, Monday digest</li>
                <li>{p.statusPages ? "Client status pages" : "—"}</li>
                <li>{p.deployWebhooks ? "Deploy webhooks" : "—"}</li>
              </ul>
              <div className="mt-auto">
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
      <p className="mt-6 text-[12px] text-ink-tertiary">Payments are handled by Paddle, our merchant of record. Taxes are calculated at checkout.</p>
    </div>
  );
}
