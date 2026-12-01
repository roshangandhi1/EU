import { describe, expect, it } from "vitest";
import { addDays, buildTrends, buildWeekReport, defaultOpsActivities, defaultOpsSpecies, plotWeeding, weeksBetween, type OpsEntry } from "../src/ops";
import { SAMPLE_WEEK } from "../src/ops/sample-week";

const MON = "2026-11-23";
const plotIds: Record<string, string> = { A001: "p1", A002: "p2", A003: "p3", A004: "p4", A005: "p5" };
const week = (mon: string, tag: string): OpsEntry[] => SAMPLE_WEEK.filter((s) => s.day >= 0).map((s, i) => ({
  id: `${tag}${i}`, workDate: addDays(mon, s.day), activityKey: s.activityKey, plotSiteId: s.plotCode ? plotIds[s.plotCode] : null,
  speciesKey: s.speciesKey, quantity: s.quantity ?? null, workers: s.workers ?? null, mandays: s.mandays ?? null, method: s.method,
}));
const entries = [...week(MON, "a"), ...week(addDays(MON, 14), "b")];

describe("forestry trends", () => {
  it("lists the Mondays in a range", () => {
    expect(weeksBetween(MON, addDays(MON, 14))).toEqual([MON, "2026-11-30", "2026-12-07"]);
    expect(weeksBetween("2026-11-25", MON)).toEqual([MON]);
  });

  it("matches the weekly report for a week, and shows empty weeks as zero", () => {
    const t = buildTrends({ activities: defaultOpsActivities, entries, fromWeek: MON, toWeek: addDays(MON, 14) });
    const r = buildWeekReport({ weekStart: MON, activities: defaultOpsActivities, species: defaultOpsSpecies, entries, hse: [], plots: new Map() });
    expect(t).toHaveLength(3);
    expect(t[0]!.labour).toBe(r.labour.total);
    expect(t[0]!.bySection).toEqual(r.labour.bySection);
    expect(t[0]!.pots).toBe(15_950);
    expect(t[0]!.entries).toBe(r.entryCount);
    expect(t[1]).toMatchObject({ labour: 0, pots: 0, haWeeded: 0, weedingMdPerHa: null, entries: 0 });
    expect(t[2]!.labour).toBe(t[0]!.labour);
  });

  it("measures weeding area and mandays per ha from weeding entries with an area", () => {
    const [w] = buildTrends({ activities: defaultOpsActivities, entries, fromWeek: MON, toWeek: MON });
    const weeding = new Set(defaultOpsActivities.filter((a) => a.isWeeding && a.unit === "ha").map((a) => a.key));
    const mine = entries.filter((e) => e.workDate >= MON && e.workDate < addDays(MON, 7) && weeding.has(e.activityKey) && (e.quantity ?? 0) > 0);
    const ha = mine.reduce((s, e) => s + (e.quantity ?? 0), 0);
    expect(w!.haWeeded).toBeCloseTo(ha, 2);
    expect(w!.weedingMdPerHa).toBeCloseTo(mine.reduce((s, e) => s + (e.mandays ?? e.workers ?? 0), 0) / ha, 2);
  });

  it("bands plots by days since their last weeding", () => {
    const w = plotWeeding(defaultOpsActivities, week(MON, "a"), ["p1", "p2", "p9"], addDays(MON, 40));
    expect(w.get("p9")).toEqual({ lastWeeding: null, daysSince: null, band: "never" });
    const p1 = w.get("p1")!;
    expect(p1.lastWeeding).not.toBeNull();
    expect(p1.band).toBe(p1.daysSince! <= 30 ? "recent" : "due");
    // Work after "today" is ignored.
    expect(plotWeeding(defaultOpsActivities, week(MON, "a"), ["p1"], addDays(MON, -1)).get("p1")!.band).toBe("never");
    expect(plotWeeding(defaultOpsActivities, week(MON, "a"), ["p1"], addDays(MON, 200)).get("p1")!.band).toBe("overdue");
  });
});
