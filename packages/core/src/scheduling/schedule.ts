export type SchedulePreset = "daily_06" | "every_12h" | "every_6h";

const PRESET_HOURS: Record<SchedulePreset, number[]> = {
  daily_06: [6],
  every_12h: [6, 18],
  every_6h: [0, 6, 12, 18],
};

/**
 * Next UTC run time strictly after `from` for a journey's preset and its
 * stagger minute (0–59). Must stay in sync with public.compute_next_run_at().
 */
export function computeNextRunAt(preset: SchedulePreset, slotMinute: number, from: Date): Date {
  const minute = Math.min(59, Math.max(0, Math.trunc(slotMinute)));
  const hours = PRESET_HOURS[preset];
  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    for (const hour of hours) {
      const candidate = new Date(
        Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + dayOffset, hour, minute)
      );
      if (candidate.getTime() > from.getTime()) return candidate;
    }
  }
  // Unreachable: every preset has at least one slot per day.
  throw new Error(`No slot found for preset ${preset}`);
}

const DAY_CODES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

/**
 * True when `now`, seen in the workspace's IANA time zone, falls within the
 * hour named by digestDayHour (e.g. "MON_08"). Invalid zones fall back to UTC.
 */
export function isDigestDue(digestDayHour: string, timeZone: string, now: Date): boolean {
  const match = /^(SUN|MON|TUE|WED|THU|FRI|SAT)_(\d{2})$/.exec(digestDayHour);
  if (!match) return false;
  const [, day, hourStr] = match;

  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
  } catch {
    return isDigestDue(digestDayHour, "UTC", now);
  }
  const weekday = parts.find((p) => p.type === "weekday")?.value.toUpperCase().slice(0, 3);
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  return weekday === day && DAY_CODES.includes(weekday as (typeof DAY_CODES)[number]) && hour === Number(hourStr);
}

export interface DigestStats {
  workspaceName: string;
  domainsMonitored: number;
  domainsHealthy: number;
  runsExecuted: number;
  openIncidents: number;
  incidentsResolved: number;
  criticalLeaks: number;
}

export function buildDigestHeadline(s: DigestStats): string {
  const leakText = s.criticalLeaks === 1 ? "1 critical leak" : `${s.criticalLeaks} critical leaks`;
  return `${s.domainsHealthy} of ${s.domainsMonitored} funnels verified healthy across ${s.runsExecuted} runs · ${leakText} · ${s.incidentsResolved} resolved`;
}
