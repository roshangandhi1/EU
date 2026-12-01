/**
 * Planting on bamboo and miombo plots is recorded once, on the plot's planting record (phone or web).
 * The weekly forestry report reads those records as work entries, so nobody logs the same planting
 * twice (Roshan, 1 Dec 2026). These activities never appear in the work-log pickers.
 */
import type { PlantingLine } from "../types";
import type { OpsEntry } from "./types";

export const PLANTING_ACTIVITY = {
  bamboo: { first: "bamboo_planting", gap: "bamboo_planting" },
  miombo: { first: "miombo_planting", gap: "miombo_gap_planting" },
} as const;

export const PLOT_RECORD_ACTIVITY_KEYS: ReadonlySet<string> = new Set(Object.values(PLANTING_ACTIVITY).flatMap((x) => [x.first, x.gap]));

/** Activities logged on the plot's planting record rather than in the work log. */
export const isPlotRecordActivity = (key: string) => PLOT_RECORD_ACTIVITY_KEYS.has(key);

/** Entry ids built from a planting record carry this prefix, so screens can link to the plot instead of an edit form. */
export const PLANTING_ENTRY_PREFIX = "planting:";
export const plantingIdOf = (entryId: string) => (entryId.startsWith(PLANTING_ENTRY_PREFIX) ? entryId.slice(PLANTING_ENTRY_PREFIX.length) : null);

export interface PlantingForReport {
  id: string;
  siteId: string;
  stream: "bamboo" | "miombo";
  plantedOn: string;
  lines: PlantingLine[];
  isGapFilling: boolean;
  /** Hectares planted: the record's own figure, or the plot's area for a whole-plot bamboo planting. */
  areaHa: number | null;
  workers: number | null;
  mandays: number | null;
  notes: string | null;
}

/** A planting record as a work entry: bamboo in hectares planted, miombo in seedlings planted. */
export function plantingAsEntry(p: PlantingForReport): OpsEntry {
  const keys = PLANTING_ACTIVITY[p.stream];
  const seedlings = p.lines.reduce((n, l) => n + (l.count ?? 0), 0);
  return {
    id: `${PLANTING_ENTRY_PREFIX}${p.id}`,
    workDate: p.plantedOn,
    activityKey: p.isGapFilling ? keys.gap : keys.first,
    plotSiteId: p.siteId,
    quantity: p.stream === "bamboo" ? (p.areaHa != null ? Math.round(p.areaHa * 100) / 100 : null) : seedlings || null,
    workers: p.workers,
    mandays: p.mandays,
    note: p.notes,
  };
}
