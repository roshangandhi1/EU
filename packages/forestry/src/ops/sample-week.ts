/**
 * One real week of forestry work (Mon 23 – Sat 28 Nov 2026, from GoCongo's weekly workbook), as
 * activity entries. Used by the tests and, shifted to a recent week, by the demo data loader.
 * Day offsets are from the week's Monday; negative offsets are the previous week's bamboo work.
 */
import type { HseKind, HseStatus } from "./types";

export interface SampleEntry {
  day: number;
  activityKey: string;
  plotCode?: string;
  locationText?: string;
  speciesKey?: string;
  quantity?: number;
  workers?: number;
  mandays?: number;
  method?: "mechanical" | "chemical";
  note?: string;
}

const N = (day: number, activityKey: string, quantity: number | undefined, mandays: number | undefined, extra: Partial<SampleEntry> = {}): SampleEntry =>
  ({ day, activityKey, quantity, mandays, workers: mandays, locationText: "Nursery", ...extra });
const B = (day: number, activityKey: string, plotCode: string, ha: number | undefined, people: number): SampleEntry =>
  ({ day, activityKey, plotCode, quantity: ha, workers: people, mandays: people, method: "mechanical" });

export const SAMPLE_WEEK: SampleEntry[] = [
  // Nursery log
  N(0, "pot_filling", 3820, 22, { note: "Filling plastic sleeves" }),
  N(0, "nursery_weeding", undefined, 4),
  N(0, "nursery_cleaning", undefined, 2),
  N(0, "seed_sowing", 4080, 2, { speciesKey: "gmelina_arborea", note: "Main bed finished" }),
  N(1, "pot_filling", 2200, 21),
  N(1, "nursery_weeding", undefined, 4),
  N(2, "pot_filling", 3000, 22),
  N(2, "nursery_weeding", undefined, 2),
  N(2, "seed_sowing", 9800, 2, { speciesKey: "e_cloeziana" }),
  N(3, "pot_filling", 3000, 20),
  N(3, "nursery_watering", undefined, 2),
  N(3, "nursery_cleaning", undefined, 4),
  N(3, "seed_sowing", 4500, 2, { speciesKey: "e_cloeziana" }),
  N(3, "seed_sowing", 4100, 2, { speciesKey: "c_mopane" }),
  N(4, "pot_filling", 1930, 12),
  N(4, "nursery_watering", undefined, 2),
  N(4, "nursery_cleaning", undefined, 2),
  N(4, "seed_sowing", 7410, 6, { speciesKey: "c_mopane" }),
  N(5, "pot_filling", 2000, 18),
  N(5, "nursery_watering", undefined, 4),
  N(5, "nursery_weeding", undefined, 4),
  N(5, "nursery_spraying", undefined, 3, { locationText: "Nursery perimeter (glyphosate)" }),
  N(5, "seed_sowing", 3570, 2, { note: "Resowing (mixed)" }),
  // Construction log
  N(0, "shade_net", undefined, 7, { locationText: "Nursery shade structure" }),
  N(0, "bed_construction", undefined, undefined, { locationText: "Nursery beds" }),
  N(1, "shade_net", undefined, 4, { locationText: "Nursery shade structure" }),
  N(1, "bed_construction", undefined, 1, { locationText: "Nursery beds" }),
  N(2, "shade_construction", undefined, 2, { locationText: "Nursery shade structure" }),
  N(2, "bed_construction", undefined, 2, { locationText: "Nursery beds" }),
  N(3, "bed_construction", undefined, 2, { locationText: "Nursery beds" }),
  N(4, "shade_construction", undefined, 2, { locationText: "Nursery shade structure" }),
  N(4, "bed_construction", undefined, 2, { locationText: "Nursery beds" }),
  N(5, "shade_net", undefined, 6, { locationText: "Nursery shade structure" }),
  // General work
  N(5, "field_slashing", undefined, 6, { locationText: "Nursery surrounds" }),
  ...[0, 1, 2].map((d) => N(d, "general_site", undefined, 2, { locationText: "Cleaners" })),
  ...[3, 4, 5].map((d) => N(d, "general_site", undefined, 3, { locationText: "Cleaners and security" })),
  // Bamboo log (previous week first, for the last-weeding dates)
  B(-5, "bamboo_ring_weeding", "A002", 3, 6),
  B(-5, "bamboo_slashing", "A003", 0.5, 6),
  B(-4, "bamboo_ring_weeding", "A002", 4, 8),
  B(-4, "bamboo_slashing", "A003", 0.8, 10),
  B(-3, "bamboo_ring_weeding", "A002", 5.5, 7),
  B(-3, "bamboo_slashing", "A003", 0.6, 8),
  B(0, "bamboo_slashing", "A003", 0.3, 9),
  B(1, "bamboo_ring_weeding", "A001", 3, 8),
  B(1, "bamboo_slashing", "A003", 0.1, 8),
  B(2, "bamboo_ring_weeding", "A001", 3, 8),
  B(2, "bamboo_slashing", "A003", 0.1, 8),
  B(3, "bamboo_ring_weeding", "A004", 3, 8),
  B(3, "bamboo_slashing", "A003", undefined, 9),
  B(4, "bamboo_ring_weeding", "A004", 4, 8),
  B(4, "bamboo_slashing", "A003", undefined, 9),
];

export const SAMPLE_HSE: { day: number; kind: HseKind; item: string; quantity?: number; unit?: string; status: HseStatus; details?: string; locationText?: string }[] = [
  { day: 5, kind: "chemical", item: "Glyphosate (Finish)", quantity: 5, unit: "L", status: "recorded", locationText: "Nursery perimeter", details: "First glyphosate use of the nursery programme. Keep clear of bamboo areas." },
];

export const SAMPLE_NARRATIVE = {
  highlights: "Indigenous sowing passed the end-November goal (C. mopane added: 11,510).\nGmelina arborea sowing complete: 13,318 in total.\nE. cloeziana: 14,300 sown (25–26 Nov).\nShade installation 95% complete; timber delivered.\nBamboo ring weeding 13 ha: A001 complete (25 Nov), now on A004; A003 slashing continues, all mechanical.",
  challenges: "No incidents and no new challenges this week.\nFirst glyphosate use: 5 L around the nursery perimeter (28 Nov), kept clear of bamboo areas.",
  logistics: "Bamboo planting on hold pending equipment.\nFencing material still outstanding.",
  priorities: "Watering; bed and shade construction completion; Miombo fire trace.\nContinue pot filling; commercial and indigenous sowing as seed allows.",
};
