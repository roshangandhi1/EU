import { describe, expect, it } from "vitest";
import { buildWeekReport, defaultOpsActivities, defaultOpsSpecies, isPlotRecordActivity, plantingAsEntry, plantingIdOf } from "../src/ops";

const plots = new Map([["s1", { code: "M001", stream: "miombo" as const }], ["s2", { code: "A001", stream: "bamboo" as const }]]);

describe("plantings feed the weekly report", () => {
  it("turns a miombo gap planting into a gap-planting entry with its person-days", () => {
    const e = plantingAsEntry({ id: "p1", siteId: "s1", stream: "miombo", plantedOn: "2026-11-24", lines: [{ species: "a", count: 300 }, { species: "b", count: 200 }], isGapFilling: true, areaHa: null, workers: 8, mandays: 4, notes: null });
    expect(e).toMatchObject({ id: "planting:p1", activityKey: "miombo_gap_planting", plotSiteId: "s1", quantity: 500, workers: 8, mandays: 4 });
    expect(plantingIdOf(e.id)).toBe("p1");
  });

  it("counts bamboo planting in hectares and adds its labour to the bamboo section", () => {
    const e = plantingAsEntry({ id: "p2", siteId: "s2", stream: "bamboo", plantedOn: "2026-11-25", lines: [{ species: "x", perHa: 400 }], isGapFilling: false, areaHa: 3.456, workers: 10, mandays: null, notes: null });
    expect(e).toMatchObject({ activityKey: "bamboo_planting", quantity: 3.46 });
    const r = buildWeekReport({ weekStart: "2026-11-23", activities: defaultOpsActivities, species: defaultOpsSpecies, entries: [e], hse: [], plots });
    expect(r.labour.bySection.bamboo).toBe(10);
    expect(r.sections.find((s) => s.section === "bamboo")!.rows.find((x) => x.key === "bamboo_planting")!.actual).toBe(3.46);
  });

  it("keeps planting activities out of the work-log pickers", () => {
    expect(["bamboo_planting", "miombo_planting", "miombo_gap_planting"].every(isPlotRecordActivity)).toBe(true);
    expect(isPlotRecordActivity("bamboo_ring_weeding")).toBe(false);
    expect(defaultOpsActivities.filter((a) => isPlotRecordActivity(a.key))).toHaveLength(3);
  });
});
