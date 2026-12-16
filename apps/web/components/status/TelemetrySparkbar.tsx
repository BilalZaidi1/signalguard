"use client";

import * as Tooltip from "@radix-ui/react-tooltip";

export interface DailyUptimeBucket {
  date: string;
  status: "passed" | "warning" | "failed" | "unmonitored";
  runs_passed: number;
  runs_total: number;
}

const BAR_COLOR: Record<DailyUptimeBucket["status"], string> = {
  passed: "bg-status-healthy",
  warning: "bg-status-warning",
  failed: "bg-status-critical",
  unmonitored: "bg-border-hairline",
};

export function TelemetrySparkbar({ days }: { days: DailyUptimeBucket[] }) {
  return (
    <Tooltip.Provider delayDuration={100}>
      <div
        className="flex items-center gap-[3px]"
        role="img"
        aria-label="30-day daily tracking health history"
      >
        {days.map((d) => (
          <Tooltip.Root key={d.date}>
            <Tooltip.Trigger asChild>
              <button
                type="button"
                aria-label={`${d.date}: ${d.status} (${d.runs_passed}/${d.runs_total} runs passed)`}
                className={`h-[22px] w-[5px] flex-1 rounded-[2px] transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ink-primary focus-visible:outline-none ${BAR_COLOR[d.status]}`}
              />
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content
                sideOffset={6}
                className="z-50 rounded-[14px] border border-border-hairline bg-surface px-2.5 py-1.5 text-[11px] text-ink-primary shadow-[0_8px_24px_-6px_rgba(9,9,11,0.08)]"
              >
                <div className="font-mono font-semibold">{d.date}</div>
                <div className="text-ink-secondary">
                  {d.status === "unmonitored"
                    ? "No runs recorded"
                    : `${d.runs_passed}/${d.runs_total} verified runs passed`}
                </div>
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        ))}
      </div>
    </Tooltip.Provider>
  );
}
