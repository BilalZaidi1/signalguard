"use client";

import { CheckCheck } from "lucide-react";
import { useState } from "react";
import { PLAN_LIMITS } from "@signalguard/core";
import { CountUp } from "@/components/motion/CountUp";
import { RevealGroup, RevealItem } from "@/components/motion/Reveal";
import { TiltCard } from "@/components/motion/TiltCard";
import { IntervalToggle } from "@/components/site/IntervalToggle";
import { PAID_TIERS, PLAN_BLURBS, annualSaving, monthlyEquivalent, planFeatures, planPrice, type BillingInterval, type PaidTier } from "@/lib/plan-features";

const COLOR: Record<PaidTier, string> = { site: "bg-mustard", agency: "bg-sky", scale: "bg-violet" };
const FEATURED: PaidTier = "agency";

/** Homepage pricing cards with a Monthly / Annual switch. */
export function PricingPlans() {
  const [interval, setInterval] = useState<BillingInterval>("month");

  return (
    <div>
      <div className="mt-10 flex justify-center">
        <IntervalToggle value={interval} onChange={setInterval} />
      </div>
      <RevealGroup className="mt-12 grid items-stretch gap-6 md:grid-cols-3">
        {PAID_TIERS.map((tier) => {
          const p = PLAN_LIMITS[tier];
          const featured = tier === FEATURED;
          return (
            <RevealItem key={tier} className="h-full">
              <TiltCard className="h-full rounded-[28px]" max={5} glare={false}>
                <div className={`relative flex h-full flex-col rounded-[28px] border p-7 ${featured ? "border-forest bg-forest text-white" : "border-border-hairline bg-canvas"}`}>
                  {featured && <span className="absolute -top-3 left-7 rounded-full bg-mustard px-3 py-1 text-[12px] font-semibold text-ink-primary">Most popular</span>}
                  <span className={`h-3 w-10 rounded-full ${COLOR[tier]}`} />
                  <p className="mt-5 text-[20px] font-semibold">{p.label}</p>
                  <p className={`mt-1 text-[15px] ${featured ? "text-white/75" : "text-ink-secondary"}`}>{PLAN_BLURBS[tier]}</p>
                  <p className="mt-6 text-[48px] leading-none font-semibold tracking-[-0.03em]">
                    $<CountUp to={planPrice(tier, interval)} />
                    <span className={`text-[16px] font-medium ${featured ? "text-white/70" : "text-ink-tertiary"}`}> /{interval}</span>
                  </p>
                  <p className={`mt-2 min-h-5 text-[14px] ${featured ? "text-white/75" : "text-ink-secondary"}`}>
                    {interval === "year" ? `${monthlyEquivalent(tier)} a month · save $${annualSaving(tier)}` : "Billed monthly, cancel any time"}
                  </p>
                  <ul className={`mt-6 mb-8 space-y-3 text-[15px] ${featured ? "text-white/85" : "text-ink-secondary"}`}>
                    {planFeatures(tier).map((item) => (
                      <li key={item} className="flex gap-2.5">
                        <CheckCheck className={`mt-0.5 h-4 w-4 shrink-0 ${featured ? "text-sage" : "text-forest"}`} />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <a
                    href="/login"
                    className={`mt-auto inline-flex items-center justify-center rounded-full px-5 py-3 text-[15px] font-medium transition-transform hover:scale-[1.03] ${featured ? "bg-white text-forest" : "bg-forest text-white hover:bg-forest-deep"}`}
                  >
                    Start with {p.label}
                  </a>
                </div>
              </TiltCard>
            </RevealItem>
          );
        })}
      </RevealGroup>
    </div>
  );
}
