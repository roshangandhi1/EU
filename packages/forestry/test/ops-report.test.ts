import { describe, expect, it } from "vitest";
import { addDays, buildWeekReport, defaultOpsActivities, defaultOpsSpecies, mergeByKey, weekStartOf, type OpsEntry, type OpsHse } from "../src/ops";
import { SAMPLE_HSE, SAMPLE_WEEK } from "../src/ops/sample-week";

const MON = "2026-11-23";
const plotIds: Record<string, string> = { A001: "p1", A002: "p2", A003: "p3", A004: "p4", A005: "p5" };
const plots = new Map(Object.entries(plotIds).map(([code, id]) => [id, { code, stream: "bamboo" as const }]));
const entries: OpsEntry[] = SAMPLE_WEEK.map((s, i) => ({
  id: `e${i}`, workDate: addDays(MON, s.day), activityKey: s.activityKey, plotSiteId: s.plotCode ? plotIds[s.plotCode] : null,
  locationText: s.locationText, speciesKey: s.speciesKey, quantity: s.quantity ?? null, workers: s.workers ?? null, mandays: s.mandays ?? null, method: s.method,
}));
const hse: OpsHse[] = SAMPLE_HSE.map((h, i) => ({ id: `h${i}`, occurredOn: addDays(MON, h.day), ...h }));
const report = () => buildWeekReport({ weekStart: MON, activities: defaultOpsActivities, species: defaultOpsSpecies, entries, hse, plots });

describe("weekly forestry report (week of 23 Nov 2026)", () => {
  it("finds the Monday of a week", () => {
    expect(weekStartOf("2026-11-28")).toBe(MON);
    expect(weekStartOf("2026-11-29")).toBe(MON); // Sunday rolls into the same week
    expect(weekStartOf(MON)).toBe(MON);
  });

  it("counts all labour, including the bamboo log the workbook left out", () => {
    const r = report();
    expect(r.labour.bySection.nursery).toBe(164);
    expect(r.labour.bySection.bamboo).toBe(75);
    expect(r.labour.bySection.construction).toBe(28);
    expect(r.labour.bySection.field + r.labour.bySection.general).toBe(21);
    expect(r.labour.total).toBe(288);
  });

  it("compares outputs with weekly targets", () => {
    const nursery = report().sections.find((s) => s.section === "nursery")!;
    const pots = nursery.rows.find((x) => x.key === "pot_filling")!;
    expect(pots.actual).toBe(15_950);
    expect(pots.pct).toBeCloseTo(1.3292, 3);
    expect(nursery.rows.find((x) => x.key === "seed_sowing")!.actual).toBe(33_460);
  });

  it("measures bamboo efficiency in mandays per hectare", () => {
    const bamboo = report().sections.find((s) => s.section === "bamboo")!;
    const rw = bamboo.rows.find((x) => x.key === "bamboo_ring_weeding")!;
    expect(rw.actual).toBe(13);
    expect(rw.mandays).toBe(32);
    expect(rw.mdPerHa).toBeCloseTo(2.46, 2);
    expect(rw.efficiency).toBe("on_target");
    const sl = bamboo.rows.find((x) => x.key === "bamboo_slashing")!;
    expect(sl.actual).toBe(0.5);
    expect(sl.missingQuantity).toBe(2);
    // Marking has a weekly target, so it shows even with no work.
    expect(bamboo.rows.find((x) => x.key === "bamboo_marking")!.actual).toBe(0);
  });

  it("tracks species from their baselines, and sowing with no species separately", () => {
    const r = report();
    const sp = (k: string) => r.species.find((s) => s.key === k)!;
    expect(sp("e_cloeziana")).toMatchObject({ thisWeek: 14_300, cumulative: 29_190 });
    expect(sp("gmelina_arborea").cumulative).toBe(13_318);
    expect(sp("c_mopane").cumulative).toBe(11_510);
    expect(r.unassignedSown).toBe(3_570);
    expect(r.sownByGroup.indigenous.cumulative).toBe(55_665);
  });

  it("lists plots worked with their last weeding", () => {
    const r = report();
    expect(r.plots.map((p) => p.code)).toEqual(["A001", "A003", "A004"]);
    expect(r.plots.find((p) => p.code === "A001")!.lastWeeding).toBe("2026-11-25");
    expect(r.plots.find((p) => p.code === "A004")!.lastWeeding).toBe("2026-11-27");
    expect(r.plots.find((p) => p.code === "A003")!.lastWeeding).toBeNull();
  });

  it("flags gaps to fix before sign-off", () => {
    const g = report().gaps;
    expect(g.filter((x) => x.kind === "no_quantity" && x.activityKey === "bamboo_slashing")).toHaveLength(2);
    expect(g.filter((x) => x.kind === "no_quantity" && x.activityKey === "shade_net")).toHaveLength(3);
    expect(g.filter((x) => x.kind === "no_species")).toHaveLength(1);
    expect(g.filter((x) => x.kind === "no_labour")).toHaveLength(1);
    expect(g.filter((x) => x.kind === "empty_day")).toHaveLength(0);
  });

  it("reports chemicals and open corrective actions", () => {
    const extra: OpsHse = { id: "ca", occurredOn: "2026-11-10", kind: "corrective_action", item: "Replace gloves", status: "open" };
    const r = buildWeekReport({ weekStart: MON, activities: defaultOpsActivities, species: defaultOpsSpecies, entries, hse: [...hse, extra], plots });
    expect(r.hse.chemicals).toEqual([{ item: "Glyphosate (Finish)", unit: "L", quantity: 5 }]);
    expect(r.hse.incidents).toBe(0);
    expect(r.hse.openActions.map((a) => a.id)).toEqual(["ca"]);
  });

  it("builds a daily grid", () => {
    const pots = report().daily.find((d) => d.key === "pot_filling")!;
    expect(pots.values).toEqual([3820, 2200, 3000, 3000, 1930, 2000, null]);
  });

  it("lets saved catalogue rows replace defaults", () => {
    const merged = mergeByKey(defaultOpsActivities, [{ ...defaultOpsActivities[0]!, weeklyTarget: 15_000 }]);
    expect(merged.find((a) => a.key === "pot_filling")!.weeklyTarget).toBe(15_000);
    expect(merged).toHaveLength(defaultOpsActivities.length);
  });
});
