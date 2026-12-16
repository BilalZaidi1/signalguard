/** One row of public.domain_daily_health(): run outcomes for a journey on a UTC day. */
export interface DailyHealthRow {
  day: string;
  journey_id: string | null;
  passed: number;
  warning: number;
  failed: number;
  errors: number;
}

/**
 * passed: every counted run passed. warning: a run was flaky, blocked by bot protection or hit an
 * out-of-stock product, but nothing failed. failed: a confirmed failure. none: no counted runs.
 * Runs that couldn't start (errors) don't count towards a day's state.
 */
export type DayState = "passed" | "warning" | "failed" | "none";

export interface DailyHealthBucket {
  date: string;
  state: DayState;
  passed: number;
  warning: number;
  failed: number;
  errors: number;
  /** passed + warning + failed */
  total: number;
}

export interface HealthSummary {
  days: number;
  monitoredDays: number;
  healthyDays: number;
  warningDays: number;
  failedDays: number;
  runs: number;
  passedRuns: number;
  failedRuns: number;
  warningRuns: number;
  /** Share of counted runs that passed, 0–100 with one decimal, or null with no runs. */
  passRate: number | null;
}

function utcDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Oldest first, ending today (UTC). Rows outside the window are ignored. */
export function buildDailyHealth(
  rows: DailyHealthRow[],
  options: { days?: number; now?: Date; journeyId?: string } = {}
): DailyHealthBucket[] {
  const days = Math.max(1, Math.min(options.days ?? 30, 90));
  const now = options.now ?? new Date();
  const byDay = new Map<string, DailyHealthBucket>();
  const buckets: DailyHealthBucket[] = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = utcDateKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset)));
    const bucket: DailyHealthBucket = { date, state: "none", passed: 0, warning: 0, failed: 0, errors: 0, total: 0 };
    byDay.set(date, bucket);
    buckets.push(bucket);
  }
  for (const row of rows) {
    if (options.journeyId && row.journey_id !== options.journeyId) continue;
    const bucket = byDay.get(String(row.day).slice(0, 10));
    if (!bucket) continue;
    bucket.passed += Number(row.passed) || 0;
    bucket.warning += Number(row.warning) || 0;
    bucket.failed += Number(row.failed) || 0;
    bucket.errors += Number(row.errors) || 0;
  }
  for (const b of buckets) {
    b.total = b.passed + b.warning + b.failed;
    b.state = b.failed > 0 ? "failed" : b.warning > 0 ? "warning" : b.passed > 0 ? "passed" : "none";
  }
  return buckets;
}

export function summarizeHealth(buckets: DailyHealthBucket[]): HealthSummary {
  const s: HealthSummary = {
    days: buckets.length,
    monitoredDays: 0,
    healthyDays: 0,
    warningDays: 0,
    failedDays: 0,
    runs: 0,
    passedRuns: 0,
    failedRuns: 0,
    warningRuns: 0,
    passRate: null,
  };
  for (const b of buckets) {
    if (b.state !== "none") s.monitoredDays++;
    if (b.state === "passed") s.healthyDays++;
    if (b.state === "warning") s.warningDays++;
    if (b.state === "failed") s.failedDays++;
    s.runs += b.total;
    s.passedRuns += b.passed;
    s.failedRuns += b.failed;
    s.warningRuns += b.warning;
  }
  s.passRate = s.runs > 0 ? Math.round((s.passedRuns / s.runs) * 1000) / 10 : null;
  return s;
}
