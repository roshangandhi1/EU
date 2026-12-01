/**
 * Week-by-week series for the trends page and dashboard card, and the weeding status of each plot
 * for the map. Pure functions over the same entries the weekly report uses.
 */
import { addDays, mandaysOf, weekStartOf } from "./report";
import type { OpsActivity, OpsEntry, OpsSection } from "./types";
import { OPS_SECTIONS } from "./types";

export interface TrendWeek {
  weekStart: string;
  entries: number;
  labour: number;
  bySection: Record<OpsSection, number>;
  /** Pots filled (activities measured in pots). */
  pots: number;
  /** Seeds sown (sowing activities, any species). */
  seeds: number;
  /** Hectares weeded (weeding activities measured in ha). */
  haWeeded: number;
  /** Mandays per hectare over weeding entries that carry an area. */
  weedingMdPerHa: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Mondays from `fromWeek` to `toWeek`, inclusive. */
export function weeksBetween(fromWeek: string, toWeek: string): string[] {
  const out: string[] = [];
  for (let w = weekStartOf(fromWeek); w <= toWeek; w = addDays(w, 7)) out.push(w);
  return out;
}

export function buildTrends(input: { activities: OpsActivity[]; entries: OpsEntry[]; fromWeek: string; toWeek: string }): TrendWeek[] {
  const acts = new Map(input.activities.map((a) => [a.key, a]));
  const weeks = weeksBetween(input.fromWeek, input.toWeek);
  const byWeek = new Map(weeks.map((w): [string, TrendWeek & { _md: number }] => [w, {
    weekStart: w, entries: 0, labour: 0, bySection: Object.fromEntries(OPS_SECTIONS.map((s) => [s, 0])) as Record<OpsSection, number>,
    pots: 0, seeds: 0, haWeeded: 0, weedingMdPerHa: null, _md: 0,
  }]));
  for (const e of input.entries) {
    const t = byWeek.get(weekStartOf(e.workDate));
    if (!t) continue;
    const a = acts.get(e.activityKey);
    const md = mandaysOf(e);
    t.entries += 1;
    t.labour += md;
    t.bySection[a?.section ?? "general"] += md;
    if (!a || e.quantity == null) continue;
    if (a.unit === "pots") t.pots += e.quantity;
    if (a.needsSpecies && a.unit === "seeds") t.seeds += e.quantity;
    if (a.isWeeding && a.unit === "ha" && e.quantity > 0) { t.haWeeded += e.quantity; t._md += md; }
  }
  return weeks.map((w) => {
    const { _md, ...t } = byWeek.get(w)!;
    return {
      ...t, labour: r2(t.labour), pots: r2(t.pots), seeds: r2(t.seeds), haWeeded: r2(t.haWeeded),
      bySection: Object.fromEntries(Object.entries(t.bySection).map(([k, v]) => [k, r2(v)])) as Record<OpsSection, number>,
      weedingMdPerHa: t.haWeeded > 0 ? r2(_md / t.haWeeded) : null,
    };
  });
}

export type WeedingBand = "recent" | "due" | "overdue" | "never";

export interface PlotWeeding {
  lastWeeding: string | null;
  daysSince: number | null;
  band: WeedingBand;
}

/** Days between two ISO dates. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Last weeding per plot as of `today`, banded for the map: within `dueAfter` days is recent, up to
 * `overdueAfter` is due, beyond that overdue; plots with no weeding on record are "never".
 */
export function plotWeeding(
  activities: OpsActivity[], entries: OpsEntry[], plotIds: string[], today: string,
  bands: { dueAfter: number; overdueAfter: number } = { dueAfter: 30, overdueAfter: 60 },
): Map<string, PlotWeeding> {
  const weeding = new Set(activities.filter((a) => a.isWeeding).map((a) => a.key));
  const last = new Map<string, string>();
  for (const e of entries) {
    if (!e.plotSiteId || !weeding.has(e.activityKey) || e.workDate > today) continue;
    const prev = last.get(e.plotSiteId);
    if (!prev || e.workDate > prev) last.set(e.plotSiteId, e.workDate);
  }
  return new Map(plotIds.map((id): [string, PlotWeeding] => {
    const d = last.get(id) ?? null;
    if (!d) return [id, { lastWeeding: null, daysSince: null, band: "never" }];
    const n = daysBetween(d, today);
    return [id, { lastWeeding: d, daysSince: n, band: n <= bands.dueAfter ? "recent" : n <= bands.overdueAfter ? "due" : "overdue" }];
  }));
}
