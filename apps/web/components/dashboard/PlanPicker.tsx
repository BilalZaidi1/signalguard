"use client";

import { CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { PLAN_LIMITS, type PlanTier } from "@signalguard/core";
import { changePlan, type ActionState } from "@/app/dashboard/actions";
import { PaddleCheckoutButton } from "@/components/dashboard/PaddleCheckout";
import { primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { IntervalToggle } from "@/components/site/IntervalToggle";
import { PAID_TIERS, PLAN_BLURBS, annualSaving, monthlyEquivalent, planFeatures, planPrice, type BillingInterval, type PaidTier } from "@/lib/plan-features";

const TILE: Record<PaidTier, string> = { site: "bg-mustard", agency: "bg-sky", scale: "bg-violet" };
const RANK: Record<PlanTier, number> = { free: 0, site: 1, agency: 2, scale: 3 };

export interface PlanPickerProps {
  currentTier: PlanTier;
  /** Billing period of the live subscription; null for subscriptions from before annual billing (all monthly). */
  currentInterval: BillingInterval | null;
  /** True when the workspace has a live Paddle subscription, so plan changes go through Paddle instead of a new checkout. */
  subscribed: boolean;
  pastDue: boolean;
  canManageBilling: boolean;
  canChangePlan: boolean;
  prices: Record<PaidTier, Partial<Record<BillingInterval, string>>>;
  workspaceId: string;
  email: string;
  usage: { domains: number; members: number };
}

function downgradeWarnings(tier: PaidTier, currentTier: PlanTier, usage: PlanPickerProps["usage"]): string[] {
  const next = PLAN_LIMITS[tier];
  const out: string[] = [];
  if (usage.domains > next.domains) {
    out.push(`${next.label} covers ${next.domains} domain${next.domains === 1 ? "" : "s"}, so ${usage.domains - next.domains} of yours will pause. Nothing is deleted.`);
  }
  if (usage.members > next.seats) {
    out.push(`${next.label} includes ${next.seats === 1 ? "1 seat" : `${next.seats} seats`} and your team has ${usage.members} members. Nobody is removed, but you can't invite anyone until you're within it.`);
  }
  if (PLAN_LIMITS[currentTier].statusPages && !next.statusPages) out.push("Client status pages and your logo switch off.");
  return out;
}

export function PlanPicker(props: PlanPickerProps) {
  const subscribedInterval: BillingInterval = props.currentInterval ?? "month";
  const [interval, setInterval] = useState<BillingInterval>(props.subscribed ? subscribedInterval : "month");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-[14px] text-ink-secondary">Pay yearly and get two months free. Taxes are added at checkout.</p>
        <IntervalToggle value={interval} onChange={setInterval} />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {PAID_TIERS.map((tier) => {
          const p = PLAN_LIMITS[tier];
          const isCurrent = props.currentTier === tier && (!props.subscribed || subscribedInterval === interval);
          return (
            <div key={tier} className={`flex flex-col rounded-[var(--radius-tile)] bg-surface p-2 ${isCurrent ? "ring-2 ring-forest" : ""}`}>
              <div className={`rounded-[18px] p-5 text-white ${TILE[tier]}`}>
                <p className="flex items-center justify-between text-[16px] font-semibold">
                  {p.label}
                  {isCurrent && <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] text-ink-primary">Current</span>}
                </p>
                <p className="mt-5 text-[36px] leading-none font-semibold tracking-tight">
                  ${planPrice(tier, interval)}
                  <span className="text-[14px] font-normal text-white/80">/{interval}</span>
                </p>
                <p className="mt-2 text-[13px] font-medium text-white/90">
                  {interval === "year" ? `${monthlyEquivalent(tier)} a month · save $${annualSaving(tier)}` : "Billed monthly"}
                </p>
                <p className="mt-1 text-[13px] text-white/85">{PLAN_BLURBS[tier]}</p>
              </div>
              <ul className="mt-4 mb-6 space-y-2 px-3 text-[14px] text-ink-secondary">
                {planFeatures(tier).map((item) => (
                  <li key={item} className="flex gap-2">
                    <CheckCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-auto px-3 pb-3">
                <PlanAction tier={tier} interval={interval} isCurrent={isCurrent} picker={props} subscribedInterval={subscribedInterval} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlanAction({
  tier,
  interval,
  isCurrent,
  picker,
  subscribedInterval,
}: {
  tier: PaidTier;
  interval: BillingInterval;
  isCurrent: boolean;
  picker: PlanPickerProps;
  subscribedInterval: BillingInterval;
}) {
  const label = PLAN_LIMITS[tier].label;
  const priceId = picker.prices[tier][interval];
  const note = (text: string) => <p className="py-2 text-center text-[13px] text-ink-tertiary">{text}</p>;

  if (isCurrent) return note(picker.subscribed ? "Your current plan" : "Current plan");
  if (!picker.canManageBilling) return note("Your role can't change the plan. Ask the workspace owner or someone with billing access.");
  if (!picker.subscribed) {
    return <PaddleCheckoutButton priceId={priceId} workspaceId={picker.workspaceId} email={picker.email} label={`Choose ${label}`} />;
  }
  if (picker.pastDue) return note("Update your card before changing plans.");
  if (!picker.canChangePlan) return note("Plan changes aren't available yet. Your current plan keeps running.");
  if (!priceId) return note("This option isn't available yet.");

  const sameTier = picker.currentTier === tier;
  const buttonLabel = sameTier
    ? `Switch to ${interval === "year" ? "annual" : "monthly"}`
    : RANK[tier] > RANK[picker.currentTier]
      ? `Upgrade to ${label}`
      : `Switch to ${label}`;
  const target = `${label}, billed ${interval === "year" ? "yearly" : "monthly"}`;
  const warnings = RANK[tier] < RANK[picker.currentTier] ? downgradeWarnings(tier, picker.currentTier, picker.usage) : [];
  return <ChangePlanButton key={`${tier}-${interval}-${subscribedInterval}`} priceId={priceId} buttonLabel={buttonLabel} target={target} warnings={warnings} />;
}

function ChangePlanButton({ priceId, buttonLabel, target, warnings }: { priceId: string; buttonLabel: string; target: string; warnings: string[] }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [state, dispatch, pending] = useActionState<ActionState, FormData>(changePlan, { ok: false, message: "" });

  // The plan itself changes when Paddle's webhook lands, usually within seconds.
  useEffect(() => {
    if (!state.ok) return;
    const timer = setTimeout(() => router.refresh(), 5000);
    return () => clearTimeout(timer);
  }, [state, router]);

  if (state.ok) {
    return (
      <p role="status" className="rounded-[14px] bg-status-healthy-bg px-3 py-2 text-[13px] text-status-healthy">
        {state.message}
      </p>
    );
  }
  if (!confirming) {
    return (
      <button type="button" className={`${primaryButton} w-full`} onClick={() => setConfirming(true)}>
        {buttonLabel}
      </button>
    );
  }
  return (
    <form action={dispatch} className="space-y-3">
      <input type="hidden" name="price_id" value={priceId} />
      <p className="text-[13px] font-medium text-ink-primary">Switch to {target}?</p>
      <p className="text-[13px] text-ink-secondary">
        Paddle works out the difference for the time left in your current billing period: you pay it today, or it&apos;s credited to your next payments.
      </p>
      {warnings.map((warning) => (
        <p key={warning} className="rounded-[14px] bg-status-warning-bg px-3 py-2 text-[13px] text-status-warning">
          {warning}
        </p>
      ))}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${primaryButton} flex-1`}>
          {pending ? "Switching…" : "Confirm"}
        </button>
        <button type="button" disabled={pending} onClick={() => setConfirming(false)} className={secondaryButton}>
          Cancel
        </button>
      </div>
      {!state.ok && state.message && (
        <p role="alert" className="text-[13px] text-status-critical">
          {state.message}
        </p>
      )}
    </form>
  );
}
