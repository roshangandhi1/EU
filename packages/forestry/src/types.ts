/** Plain record shapes shared by the database schema, the server and the phone (no Drizzle here). */
/**
 * One species on a planting record. Bamboo records `perHa` (plants per hectare; the total is
 * perHa x the plot's area, see plantsOnLine); miombo, and bamboo records made before
 * 1 Dec 2026, record `count` (plants planted). A line has one or the other.
 */
export type PlantingLine = { species: string; count?: number; perHa?: number; batchId?: string; natural?: false };

/**
 * Hectares a planting's per-hectare lines apply to: the area it covered when given (never more
 * than the plot), else the whole plot (Roshan, 1 Dec 2026: plantings can cover part of a plot).
 */
export function plantedArea(plotAreaHa: number, areaPlantedHa?: number | null): number {
  const plot = Math.max(0, plotAreaHa);
  return typeof areaPlantedHa === "number" && areaPlantedHa > 0 ? Math.min(areaPlantedHa, plot || areaPlantedHa) : plot;
}

/** Plants a planting event stands for on a plot of `plotAreaHa` hectares. */
export function plantsOfEvent(e: { lines: PlantingLine[]; areaPlantedHa?: number | null }, plotAreaHa: number): number {
  const ha = plantedArea(plotAreaHa, e.areaPlantedHa);
  return e.lines.reduce((n, l) => n + plantsOnLine(l, ha), 0);
}

/**
 * Plants a line stands for on `areaHa` hectares (use plantedArea for a planting's area). Not rounded, so 400/ha on any area is
 * exactly 400/ha for the density rule; round only for display.
 */
export function plantsOnLine(l: PlantingLine, areaHa: number): number {
  if (typeof l.perHa === "number") return l.perHa * Math.max(0, areaHa);
  return l.count ?? 0;
}

export type SampleCount = {
  species: string;
  alive: number;
  dead: number;
  /** Miombo: natural regenerants counted separately from planted stock. */
  naturalAlive?: number;
  heightClass?: "lt50cm" | "50_150cm" | "150_300cm" | "gt300cm";
};

export type SamplePlot = {
  /** Index of the app-generated point for this visit, so the same draw can be reproduced. */
  pointIndex: number;
  lat: number;
  lng: number;
  gpsAccuracyM?: number;
  radiusM: number;
  counts: SampleCount[];
  skipped?: "inaccessible" | "flooded" | "other";
};
