"use client";

import type { BillingInterval } from "@/lib/plan-features";

/** Monthly / Annual switch for pricing cards. */
export function IntervalToggle({ value, onChange, className = "" }: { value: BillingInterval; onChange: (value: BillingInterval) => void; className?: string }) {
  return (
    <div role="group" aria-label="Billing period" className={`inline-flex items-center gap-1 rounded-full border border-border-hairline bg-surface p-1 ${className}`}>
      {(["month", "year"] as const).map((option) => {
        const active = value === option;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
              active ? "bg-forest text-white" : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            {option === "month" ? "Monthly" : "Annual"}
            {option === "year" && (
              <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${active ? "bg-white/20 text-white" : "bg-sage-soft text-forest"}`}>2 months free</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
