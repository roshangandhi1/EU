import { describe, expect, it } from "vitest";
import { plantedArea, plantsOfEvent } from "../src/types";
import { computeIndicator, miomboRegeneratingHa, withAdmitted, type PlotInput } from "../src/indicators";

const T = (s: string) => new Date(s);
const stamp = (id: string, captured: string, received = captured) => ({ id, deviceTime: T(captured), serverTime: T(received) });

function bambooPlot(over: Partial<PlotInput> = {}): PlotInput {
  return {
    siteId: "p1", code: "KBK-B-001", stream: "bamboo",
    boundaries: [{ ...stamp("b1", "2026-08-01T10:00:00Z"), areaHa: 10 }],
    approvals: [{ ...stamp("a1", "2026-08-01T11:00:00Z"), boundaryId: "b1", effectiveFrom: "2026-08-01" }],
    plantings: [{ ...stamp("e1", "2026-09-10T10:00:00Z"), plantedOn: "2026-09-10", lines: [{ species: "bambusa_vulgaris", count: 4200 }], isGapFilling: false, photos: ["f1"] }],
    visits: [],
    ...over,
  };
}
const bambooRules = { densityRulePerHa: 400 };

describe("2.2.1 bamboo", () => {
  it("counts a plot at density with evidence", () => {
    const r = computeIndicator([bambooPlot()], "2026-10-16", "captured", bambooRules);
    expect(r.hectaresCounted).toBe(10);
    expect(r.plots[0]!.plantedPerHa).toBe(420);
  });

  it("does not count planting after the as-at date", () => {
    const r = computeIndicator([bambooPlot()], "2026-09-09", "captured", bambooRules);
    expect(r.plots[0]!.outcome).toBe("not_planted");
  });

  it("below density goes to pipeline", () => {
    const p = bambooPlot({ plantings: [{ ...stamp("e1", "2026-09-10T10:00:00Z"), plantedOn: "2026-09-10", lines: [{ species: "x", count: 3000 }], isGapFilling: false, photos: ["f"] }] });
    const r = computeIndicator([p], "2026-10-16", "captured", bambooRules);
    expect(r.hectaresCounted).toBe(0);
    expect(r.hectaresPipeline).toBe(10);
    expect(r.plots[0]!.outcome).toBe("below_density");
  });

  it("gap filling counts towards density by default, and can be excluded", () => {
    const p = bambooPlot({ plantings: [
      { ...stamp("e1", "2026-09-10T10:00:00Z"), plantedOn: "2026-09-10", lines: [{ species: "x", count: 3500 }], isGapFilling: false, photos: ["f"] },
      { ...stamp("e2", "2026-10-01T10:00:00Z"), plantedOn: "2026-10-01", lines: [{ species: "x", count: 600 }], isGapFilling: true, photos: [] },
    ] });
    expect(computeIndicator([p], "2026-10-16", "captured", { ...bambooRules, countGapFilling: false }).hectaresCounted).toBe(0);
    expect(computeIndicator([p], "2026-10-16", "captured", bambooRules).hectaresCounted).toBe(10);
  });

  it("per-hectare planting: total = per ha x area of the boundary in force, density exact on odd areas", () => {
    const odd = 10 / 3; // 3.333... ha
    const p = bambooPlot({
      boundaries: [{ ...stamp("b1", "2026-08-01T10:00:00Z"), areaHa: odd }],
      plantings: [{ ...stamp("e1", "2026-09-10T10:00:00Z"), plantedOn: "2026-09-10", lines: [{ species: "bambusa_vulgaris", perHa: 250 }, { species: "oxytenanthera_abyssinica", perHa: 150 }], isGapFilling: false, photos: ["f"] }],
    });
    const r = computeIndicator([p], "2026-10-16", "captured", bambooRules);
    expect(r.plots[0]!.plantedPerHa).toBeCloseTo(400, 9);
    expect(r.plots[0]!.outcome).toBe("counted");
    // A larger approved boundary later lowers neither the per-ha figure nor the rule result.
    const bigger = bambooPlot({
      boundaries: [{ ...stamp("b1", "2026-08-01T10:00:00Z"), areaHa: 10 }, { ...stamp("b2", "2026-11-01T10:00:00Z"), areaHa: 20 }],
      approvals: [{ ...stamp("a1", "2026-08-01T11:00:00Z"), boundaryId: "b1", effectiveFrom: "2026-08-01" }, { ...stamp("a2", "2026-11-01T11:00:00Z"), boundaryId: "b2", effectiveFrom: "2026-11-01" }],
      plantings: [{ ...stamp("e1", "2026-09-10T10:00:00Z"), plantedOn: "2026-09-10", lines: [{ species: "bambusa_vulgaris", perHa: 420 }], isGapFilling: false, photos: ["f"] }],
    });
    expect(computeIndicator([bigger], "2026-11-30", "captured", bambooRules).hectaresCounted).toBe(20);
  });

  it("older count lines and per-ha lines add up on the same plot", () => {
    const p = bambooPlot({ plantings: [
      { ...stamp("e1", "2026-09-10T10:00:00Z"), plantedOn: "2026-09-10", lines: [{ species: "x", count: 2000 }], isGapFilling: false, photos: ["f"] },
      { ...stamp("e2", "2026-10-01T10:00:00Z"), plantedOn: "2026-10-01", lines: [{ species: "x", perHa: 200 }], isGapFilling: false, photos: [] },
    ] });
    expect(computeIndicator([p], "2026-10-16", "captured", bambooRules).plots[0]!.plantedPerHa).toBeCloseTo(400, 9);
  });

  it("area planted: two halves at 400/ha make 400/ha; one half alone is 200/ha (Roshan, 1 Dec)", () => {
    const half = (id: string, on: string) => ({ ...stamp(id, `${on}T10:00:00Z`), plantedOn: on, lines: [{ species: "bambusa_vulgaris", perHa: 400 }], areaPlantedHa: 5, isGapFilling: false, photos: ["f"] });
    const one = bambooPlot({ plantings: [half("e1", "2026-09-10")] });
    const r1 = computeIndicator([one], "2026-10-16", "captured", bambooRules).plots[0]!;
    expect(r1.plantedPerHa).toBeCloseTo(200, 9);
    expect(r1.outcome).not.toBe("counted");
    const both = bambooPlot({ plantings: [half("e1", "2026-09-10"), half("e2", "2026-10-01")] });
    expect(computeIndicator([both], "2026-10-16", "captured", bambooRules).plots[0]!.plantedPerHa).toBeCloseTo(400, 9);
    // Blank (whole plot) and an area larger than the plot both mean the whole plot.
    expect(plantsOfEvent({ lines: [{ species: "x", perHa: 400 }] }, 10)).toBe(4000);
    expect(plantsOfEvent({ lines: [{ species: "x", perHa: 400 }], areaPlantedHa: 25 }, 10)).toBe(4000);
    expect(plantedArea(10, 2.5)).toBe(2.5);
  });

  it("requires photo evidence", () => {
    const p = bambooPlot({ plantings: [{ ...stamp("e1", "2026-09-10T10:00:00Z"), plantedOn: "2026-09-10", lines: [{ species: "x", count: 4200 }], isGapFilling: false, photos: [] }] });
    expect(computeIndicator([p], "2026-10-16", "captured", bambooRules).plots[0]!.outcome).toBe("missing_evidence");
  });

  it("counts a photo only once it has reached the server, and by the as-at date in evidence mode", () => {
    const p = bambooPlot();
    const none = new Map<string, Date>();
    expect(computeIndicator([p], "2026-10-16", "captured", { ...bambooRules, photoUploadedAt: none }).plots[0]!.outcome).toBe("missing_evidence");
    const late = new Map([["f1", T("2026-10-20T08:00:00Z")]]);
    expect(computeIndicator([p], "2026-10-16", "captured", { ...bambooRules, photoUploadedAt: late }).plots[0]!.outcome).toBe("counted");
    expect(computeIndicator([p], "2026-10-16", "evidence", { ...bambooRules, photoUploadedAt: late }).plots[0]!.outcome).toBe("missing_evidence");
    expect(computeIndicator([p], "2026-10-21", "evidence", { ...bambooRules, photoUploadedAt: late }).plots[0]!.outcome).toBe("counted");
  });

  it("needs an authoritative boundary in force on the date", () => {
    const p = bambooPlot({ approvals: [] });
    expect(computeIndicator([p], "2026-10-16", "captured", bambooRules).plots[0]!.outcome).toBe("no_authoritative_boundary");
  });

  it("uses the boundary version in force at the as-at date", () => {
    const p = bambooPlot({
      boundaries: [{ ...stamp("b1", "2026-08-01T10:00:00Z"), areaHa: 10 }, { ...stamp("b2", "2028-01-01T10:00:00Z"), areaHa: 20 }],
      approvals: [
        { ...stamp("a1", "2026-08-01T11:00:00Z"), boundaryId: "b1", effectiveFrom: "2026-08-01" },
        { ...stamp("a2", "2028-01-01T11:00:00Z"), boundaryId: "b2", effectiveFrom: "2028-01-01" },
      ],
    });
    expect(computeIndicator([p], "2027-06-01", "captured", bambooRules).plots[0]!.areaHa).toBe(10);
    expect(computeIndicator([p], "2028-06-01", "captured", bambooRules).plots[0]!.areaHa).toBe(20);
  });

  it("a voided approval withdraws the boundary", () => {
    const p = bambooPlot();
    p.approvals[0]!.voidedAt = T("2026-09-01T00:00:00Z");
    expect(computeIndicator([p], "2026-10-16", "captured", bambooRules).plots[0]!.outcome).toBe("no_authoritative_boundary");
  });

  it("evidence mode: synced after cut-off is listed, not counted, until accepted", () => {
    const late = { ...stamp("e1", "2026-10-10T10:00:00Z", "2026-10-20T08:00:00Z"), plantedOn: "2026-10-10", lines: [{ species: "x", count: 4200 }], isGapFilling: false, photos: ["f"] };
    const p = bambooPlot({ plantings: [late] });
    const captured = computeIndicator([p], "2026-10-16", "captured", bambooRules);
    const evidence = computeIndicator([p], "2026-10-16", "evidence", bambooRules);
    expect(captured.hectaresCounted).toBe(10);
    expect(evidence.hectaresCounted).toBe(0);
    expect(evidence.plots[0]!.lateSynced).toEqual(["e1"]);
    const accepted = bambooPlot({ plantings: [{ ...late, lateAccepted: true }] });
    expect(computeIndicator([accepted], "2026-10-16", "evidence", bambooRules).hectaresCounted).toBe(10);
  });

  it("voided records do not count", () => {
    const p = bambooPlot();
    p.plantings[0]!.voidedAt = T("2026-09-11T00:00:00Z");
    expect(computeIndicator([p], "2026-10-16", "captured", bambooRules).hectaresCounted).toBe(0);
    // ...but an as-at date before the void still shows it
    expect(computeIndicator([p], "2026-09-10", "captured", bambooRules).hectaresCounted).toBe(10);
  });
});

describe("2.1.1 miombo, both readings", () => {
  const native = new Set(["pterocarpus_angolensis", "afzelia_quanzensis"]);
  const rules = { densityRulePerHa: 300, isNative: (s: string) => native.has(s) };
  const sample = (alive: number, natural: number) => ({
    pointIndex: 0, lat: 0, lng: 0, radiusM: 10,
    counts: [{ species: "pterocarpus_angolensis", alive, dead: 0, naturalAlive: natural }, { species: "eucalyptus", alive: 50, dead: 0 }],
  });
  const plot: PlotInput = {
    siteId: "m1", code: "MLB-M-001", stream: "miombo",
    boundaries: [{ ...stamp("b", "2026-12-01T10:00:00Z"), areaHa: 5 }],
    approvals: [{ ...stamp("a", "2026-12-01T11:00:00Z"), boundaryId: "b", effectiveFrom: "2026-12-01" }],
    plantings: [{ ...stamp("e", "2026-12-15T10:00:00Z"), plantedOn: "2026-12-15", isGapFilling: false, photos: ["f"],
      lines: [{ species: "pterocarpus_angolensis", count: 1000 }, { species: "afzelia_quanzensis", count: 600 }, { species: "eucalyptus", count: 5000 }] }],
    visits: [{ ...stamp("v", "2027-06-01T10:00:00Z"), visitedOn: "2027-06-01", photos: [], samples: [sample(8, 2), sample(9, 1)] }],
  };

  it("reading A counts native seedlings only", () => {
    const r = computeIndicator([plot], "2026-12-31", "captured", rules);
    expect(r.plots[0]!.plantedPerHa).toBe(320);
    expect(r.hectaresCounted).toBe(5);
    expect(r.plots[0]!.regeneration).toBeNull();
  });

  it("reading B uses the latest sample, natural regenerants included, non-native excluded", () => {
    const r = computeIndicator([plot], "2027-06-30", "captured", rules);
    const reg = r.plots[0]!.regeneration!;
    // 10 living natives per 314 m2 circle ≈ 318/ha
    expect(reg.livingNativePerHa.value).toBeCloseTo(10 / (Math.PI * 100 / 10_000), 3);
    expect(reg.meets).toBe(true);
    expect(miomboRegeneratingHa(r)).toBe(5);
  });
});

describe("admitted late records (DATA-5)", () => {
  it("a late planting counts in evidence mode only once admitted, with its late photo", () => {
    const p = bambooPlot({ plantings: [{ ...stamp("e1", "2026-09-10T10:00:00Z", "2026-10-20T10:00:00Z"), plantedOn: "2026-09-10", lines: [{ species: "x", count: 4200 }], isGapFilling: false, photos: ["f1"] }] });
    const up = new Map([["f1", T("2026-10-20T10:05:00Z")]]);
    const rules = { ...bambooRules, photoUploadedAt: up };
    const before = computeIndicator([p], "2026-10-16", "evidence", rules);
    expect(before.hectaresCounted).toBe(0);
    expect(before.plots[0]!.lateSynced).toEqual(["e1"]);
    expect(computeIndicator(withAdmitted([p], new Set(["e1"])), "2026-10-16", "evidence", rules).hectaresCounted).toBe(10);
    expect(computeIndicator(withAdmitted([p], new Set(["other"])), "2026-10-16", "evidence", rules).hectaresCounted).toBe(0);
  });
});


import { plantingEventSchema } from "../src/validation";
import { speciesName, speciesKey } from "../src/species";
import { defaultSettings } from "../src/defaults";
describe("planting lines and species names", () => {
  it("a line has a count or a per-hectare figure, never both or neither", () => {
    const base = { plantedOn: "2026-11-01", photos: [] };
    expect(plantingEventSchema.safeParse({ ...base, lines: [{ species: "a", perHa: 400 }] }).success).toBe(true);
    expect(plantingEventSchema.safeParse({ ...base, lines: [{ species: "a", count: 400 }] }).success).toBe(true);
    expect(plantingEventSchema.safeParse({ ...base, lines: [{ species: "a", count: 4, perHa: 400 }] }).success).toBe(false);
    expect(plantingEventSchema.safeParse({ ...base, lines: [{ species: "a" }] }).success).toBe(false);
  });
  it("bamboo species read 'Latin (colour)' in both languages, from keys or old Latin values", () => {
    const list = defaultSettings.bamboo.speciesList;
    expect(list.map((x) => x.latin)).toEqual(["Bambusa vulgaris", "Oxytenanthera abyssinica"]);
    expect(speciesName(list, "bambusa_vulgaris", "en")).toBe("Bambusa vulgaris (green)");
    expect(speciesName(list, "Oxytenanthera abyssinica", "fr")).toBe("Oxytenanthera abyssinica (jaune)");
    expect(speciesName(list, "unknown", "en")).toBe("unknown");
    expect(speciesKey("Dendrocalamus  strictus")).toBe("dendrocalamus_strictus");
  });
});
