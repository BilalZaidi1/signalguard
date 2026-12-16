import { describe, expect, it } from "vitest";
import { PLAN_LIMITS, buildDailyHealth, canManageWorkspace, summarizeHealth, type DailyHealthRow } from "../index.ts";

const now = new Date("2026-12-16T15:00:00Z");
const row = (day: string, p: Partial<DailyHealthRow>): DailyHealthRow => ({
  day,
  journey_id: "j1",
  passed: 0,
  warning: 0,
  failed: 0,
  errors: 0,
  ...p,
});

describe("buildDailyHealth", () => {
  it("returns one bucket per UTC day, oldest first, ending today", () => {
    const b = buildDailyHealth([], { now });
    expect(b).toHaveLength(30);
    expect(b[0]!.date).toBe("2026-11-17");
    expect(b[29]!.date).toBe("2026-12-16");
    expect(b.every((d) => d.state === "none")).toBe(true);
  });

  it("ranks a confirmed failure over warnings and passes", () => {
    const b = buildDailyHealth(
      [
        row("2026-12-16", { passed: 3, failed: 1 }),
        row("2026-12-15", { passed: 2, warning: 1 }),
        row("2026-12-14", { passed: 4 }),
        row("2026-12-13", { errors: 2 }),
      ],
      { now }
    );
    const byDate = Object.fromEntries(b.map((d) => [d.date, d]));
    expect(byDate["2026-12-16"]!.state).toBe("failed");
    expect(byDate["2026-12-15"]!.state).toBe("warning");
    expect(byDate["2026-12-14"]!.state).toBe("passed");
    // Runs that never started don't make a day healthy or unhealthy.
    expect(byDate["2026-12-13"]!.state).toBe("none");
    expect(byDate["2026-12-13"]!.errors).toBe(2);
  });

  it("sums journeys for a domain view and filters to one journey", () => {
    const rows = [row("2026-12-16", { passed: 1 }), { ...row("2026-12-16", { failed: 1 }), journey_id: "j2" }];
    expect(buildDailyHealth(rows, { now }).at(-1)).toMatchObject({ state: "failed", passed: 1, failed: 1, total: 2 });
    expect(buildDailyHealth(rows, { now, journeyId: "j1" }).at(-1)).toMatchObject({ state: "passed", total: 1 });
  });

  it("ignores rows outside the window and accepts timestamp-style days", () => {
    const b = buildDailyHealth([row("2026-10-01", { failed: 5 }), row("2026-12-10T00:00:00+00:00", { passed: 2 })], { now, days: 7 });
    expect(b).toHaveLength(7);
    expect(b.reduce((n, d) => n + d.failed, 0)).toBe(0);
    expect(b.find((d) => d.date === "2026-12-10")!.passed).toBe(2);
  });
});

describe("summarizeHealth", () => {
  it("counts days by state and the share of runs that passed", () => {
    const s = summarizeHealth(
      buildDailyHealth(
        [row("2026-12-16", { passed: 3, failed: 1 }), row("2026-12-15", { passed: 2, warning: 1 }), row("2026-12-14", { passed: 4 })],
        { now }
      )
    );
    expect(s).toMatchObject({ monitoredDays: 3, healthyDays: 1, warningDays: 1, failedDays: 1, runs: 11, passedRuns: 9 });
    expect(s.passRate).toBe(81.8);
  });

  it("has no pass rate without runs", () => {
    expect(summarizeHealth(buildDailyHealth([], { now })).passRate).toBeNull();
  });
});

describe("plans and roles", () => {
  it("prices annual plans at ten months", () => {
    for (const p of Object.values(PLAN_LIMITS)) expect(p.priceUsdAnnual).toBe(p.priceUsdMonthly * 10);
  });
  it("gives teams to Agency and Scale only", () => {
    expect([PLAN_LIMITS.free.seats, PLAN_LIMITS.site.seats, PLAN_LIMITS.agency.seats, PLAN_LIMITS.scale.seats]).toEqual([1, 1, 5, 15]);
  });
  it("lets owners and admins manage the workspace", () => {
    expect(["owner", "admin", "member", null].map((r) => canManageWorkspace(r as never))).toEqual([true, true, false, false]);
  });
});
