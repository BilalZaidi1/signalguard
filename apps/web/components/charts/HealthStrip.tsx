"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import type { DailyHealthBucket, DayState } from "@signalguard/core";
import { describeDay, plural } from "@/lib/health-format";

/** Status colors carry state only, and every state is also named in the legend, tooltip and table. */
const CELL: Record<DayState, string> = {
  passed: "bg-status-healthy",
  warning: "bg-status-warning",
  failed: "bg-status-critical",
  none: "bg-border-hairline",
};

const STATE_LABEL: Record<DayState, string> = {
  passed: "Healthy",
  warning: "Warning",
  failed: "Confirmed failure",
  none: "No runs",
};

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function formatDay(date: string): string {
  return dayFmt.format(new Date(`${date}T12:00:00Z`));
}

export function HealthStrip({
  buckets,
  label,
  size = "md",
  showLegend = true,
  showTable = true,
}: {
  buckets: DailyHealthBucket[];
  /** Names the chart for screen readers, e.g. "shop.example.com, daily health over 30 days". */
  label: string;
  size?: "md" | "sm";
  showLegend?: boolean;
  showTable?: boolean;
}) {
  const height = size === "sm" ? "h-[18px]" : "h-[30px]";
  const daysWithRuns = buckets.filter((b) => b.total > 0 || b.errors > 0).reverse();
  return (
    <Tooltip.Provider delayDuration={60}>
      <figure className="min-w-0">
        <div role="group" aria-label={label} className="flex items-stretch">
          {buckets.map((b) => (
            <Tooltip.Root key={b.date}>
              <Tooltip.Trigger asChild>
                <button
                  type="button"
                  aria-label={`${formatDay(b.date)}: ${STATE_LABEL[b.state]}. ${describeDay(b)}`}
                  className="group flex-1 px-[1px] py-1 focus-visible:outline-none"
                >
                  <span
                    className={`block ${height} rounded-[3px] ${CELL[b.state]} transition-opacity group-hover:opacity-75 group-focus-visible:ring-2 group-focus-visible:ring-ink-primary group-focus-visible:ring-offset-1`}
                  />
                </button>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="top"
                  sideOffset={4}
                  className="z-50 max-w-[240px] rounded-[14px] border border-border-hairline bg-surface px-3 py-2 text-[12px] shadow-[0_8px_24px_-6px_rgba(9,9,11,0.12)]"
                >
                  <p className="font-semibold text-ink-primary">{describeDay(b)}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-ink-secondary">
                    <span className={`inline-block h-[3px] w-3 rounded-full ${CELL[b.state]}`} aria-hidden="true" />
                    {STATE_LABEL[b.state]} · {formatDay(b.date)}
                  </p>
                  {b.errors > 0 && b.total > 0 && (
                    <p className="mt-0.5 text-ink-tertiary">{plural(b.errors, "run", "runs")} couldn't start</p>
                  )}
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          ))}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[11px] text-ink-tertiary" aria-hidden="true">
          <span>{buckets.length} days ago</span>
          <span>Today (UTC)</span>
        </div>
        {showLegend && (
          <figcaption className="mt-3">
            <HealthLegend />
          </figcaption>
        )}
        {showTable && (
          <details className="mt-3 text-[13px]">
            <summary className="cursor-pointer text-ink-secondary hover:text-ink-primary">Daily breakdown</summary>
            {daysWithRuns.length === 0 ? (
              <p className="mt-2 text-ink-tertiary">No runs in this period.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="text-[12px] text-ink-tertiary">
                    <tr>
                      <th className="py-1 pr-3 font-medium">Day (UTC)</th>
                      <th className="py-1 pr-3 font-medium">Status</th>
                      <th className="py-1 pr-3 text-right font-medium">Passed</th>
                      <th className="py-1 pr-3 text-right font-medium">Warnings</th>
                      <th className="py-1 pr-3 text-right font-medium">Failed</th>
                      <th className="py-1 text-right font-medium">Couldn't start</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline tabular-nums">
                    {daysWithRuns.map((b) => (
                      <tr key={b.date}>
                        <td className="py-1.5 pr-3 text-ink-secondary">{formatDay(b.date)}</td>
                        <td className="py-1.5 pr-3 text-ink-primary">{STATE_LABEL[b.state]}</td>
                        <td className="py-1.5 pr-3 text-right">{b.passed}</td>
                        <td className="py-1.5 pr-3 text-right">{b.warning}</td>
                        <td className="py-1.5 pr-3 text-right">{b.failed}</td>
                        <td className="py-1.5 text-right">{b.errors}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </details>
        )}
      </figure>
    </Tooltip.Provider>
  );
}

/** Names each status color; shown once when several strips share a page. */
export function HealthLegend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-secondary">
      {(["passed", "warning", "failed", "none"] as const).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={`inline-block h-3 w-2 rounded-[2px] ${CELL[s]}`} aria-hidden="true" />
          {STATE_LABEL[s]}
        </span>
      ))}
    </div>
  );
}
