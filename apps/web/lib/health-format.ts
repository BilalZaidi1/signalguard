import type { DailyHealthBucket, HealthSummary } from "@signalguard/core";

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The plain-English line for one day, used by the tooltip, the screen-reader label and the table. */
export function describeDay(b: DailyHealthBucket): string {
  if (b.total === 0) return b.errors > 0 ? `No completed runs (${plural(b.errors, "run", "runs")} couldn't start)` : "No runs";
  const parts = [`${b.passed} of ${plural(b.total, "run", "runs")} passed`];
  if (b.failed) parts.push(plural(b.failed, "confirmed failure", "confirmed failures"));
  if (b.warning) parts.push(plural(b.warning, "warning", "warnings"));
  return parts.join(" · ");
}

export function summarizeHealthLine(s: HealthSummary): string {
  if (s.runs === 0) return `No journey runs in the last ${s.days} days.`;
  const parts = [`${s.passRate}% of ${plural(s.runs, "run", "runs")} passed`];
  if (s.failedDays) parts.push(plural(s.failedDays, "day with a confirmed failure", "days with a confirmed failure"));
  if (s.warningDays) parts.push(plural(s.warningDays, "day with warnings", "days with warnings"));
  return parts.join(" · ");
}
