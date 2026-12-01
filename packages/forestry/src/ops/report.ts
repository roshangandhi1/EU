/**
 * The weekly forestry report, computed from logged work. Pure: no database, so the web, the phone
 * and the tests all get the same numbers.
 *
 * A reporting week runs Monday to Sunday; Monday to Saturday are the working days checked for gaps.
 * Labour is counted in mandays (LU): an entry's mandays, or its number of workers when mandays is blank.
 */
import { OPS_SECTIONS, type OpsActivity, type OpsEntry, type OpsHse, type OpsSection, type OpsSpecies, type OpsUnit, type SpeciesGroup } from "./types";

export const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The Monday on or before a date. */
export function weekStartOf(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((dow + 6) % 7));
}

export const isMonday = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && weekStartOf(iso) === iso;

export const mandaysOf = (e: Pick<OpsEntry, "mandays" | "workers">) => e.mandays ?? e.workers ?? 0;

const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;

export interface ReportRow {
  key: string;
  nameEn: string;
  nameFr: string;
  unit: OpsUnit;
  target: number | null;
  targetBasis: string | null;
  actual: number | null;
  pct: number | null;
  mandays: number;
  mdPerHa: number | null;
  mdPerHaTarget: number | null;
  efficiency: "on_target" | "above_target" | null;
  entries: number;
  missingQuantity: number;
}

export interface PlotWeek {
  siteId: string;
  code: string;
  stream: "bamboo" | "miombo";
  work: { key: string; quantity: number | null; mandays: number }[];
  lastWeeding: string | null;
}

export interface SpeciesRow {
  key: string;
  name: string;
  speciesGroup: SpeciesGroup;
  baseline: number;
  thisWeek: number;
  cumulative: number;
}

export type GapKind = "no_quantity" | "no_species" | "no_plot" | "no_labour" | "empty_day";
export interface Gap { kind: GapKind; date: string; entryId?: string; activityKey?: string }

export interface OpsWeekReport {
  weekStart: string;
  weekEnd: string;
  days: string[];
  entryCount: number;
  labour: { total: number; bySection: Record<OpsSection, number> };
  sections: { section: OpsSection; rows: ReportRow[] }[];
  plots: PlotWeek[];
  species: SpeciesRow[];
  unassignedSown: number;
  sownByGroup: Record<SpeciesGroup, { thisWeek: number; cumulative: number }>;
  daily: { key: string; section: OpsSection; unit: OpsUnit; values: (number | null)[]; mandays: number[] }[];
  dailyLabour: Record<OpsSection, number[]>;
  hse: {
    chemicals: { item: string; unit: string | null; quantity: number }[];
    incidents: number;
    challenges: number;
    openActions: OpsHse[];
    items: OpsHse[];
  };
  gaps: Gap[];
}

export type OpsWeekSnapshot = OpsWeekReport & { narrative: Record<string, string> };

export interface ReportInput {
  weekStart: string;
  activities: OpsActivity[];
  species: OpsSpecies[];
  /** Live entries up to the end of the week (earlier weeks are used for cumulative figures). */
  entries: OpsEntry[];
  /** Live HSE records up to the end of the week. */
  hse: OpsHse[];
  plots: Map<string, { code: string; stream: "bamboo" | "miombo" }>;
}

const zeroSections = <T>(f: () => T) => Object.fromEntries(OPS_SECTIONS.map((s) => [s, f()])) as Record<OpsSection, T>;

export function buildWeekReport(input: ReportInput): OpsWeekReport {
  const { weekStart } = input;
  const weekEnd = addDays(weekStart, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const inWeek = (d: string) => d >= weekStart && d <= weekEnd;
  const acts = new Map(input.activities.map((a) => [a.key, a]));
  const week = input.entries.filter((e) => inWeek(e.workDate));

  const labour = { total: 0, bySection: zeroSections(() => 0) };
  const dailyLabour = zeroSections(() => days.map(() => 0));
  const gaps: Gap[] = [];

  const byKey = new Map<string, OpsEntry[]>();
  for (const e of week) {
    const a = acts.get(e.activityKey);
    const md = mandaysOf(e);
    const section = a?.section ?? "general";
    labour.total += md;
    labour.bySection[section] += md;
    dailyLabour[section][days.indexOf(e.workDate)]! += md;
    byKey.set(e.activityKey, [...(byKey.get(e.activityKey) ?? []), e]);
    if (!a) continue;
    if (a.unit !== "none" && (e.quantity == null)) gaps.push({ kind: "no_quantity", date: e.workDate, entryId: e.id, activityKey: a.key });
    if (a.needsSpecies && !e.speciesKey) gaps.push({ kind: "no_species", date: e.workDate, entryId: e.id, activityKey: a.key });
    if (a.location === "plot" && !e.plotSiteId) gaps.push({ kind: "no_plot", date: e.workDate, entryId: e.id, activityKey: a.key });
    if (e.mandays == null && e.workers == null) gaps.push({ kind: "no_labour", date: e.workDate, entryId: e.id, activityKey: a.key });
  }
  for (const d of days.slice(0, 6)) if (!week.some((e) => e.workDate === d)) gaps.push({ kind: "empty_day", date: d });

  const ordered = [...input.activities].sort((a, b) => a.sortOrder - b.sortOrder);
  // Entries whose activity has left the catalogue still count, listed under "general" by their key.
  for (const k of byKey.keys()) {
    if (!acts.has(k)) ordered.push({ key: k, nameEn: k, nameFr: k, section: "general", unit: "none", location: "none", needsSpecies: false, asksMethod: false, isWeeding: false, weeklyTarget: null, targetBasis: null, mdPerHaTarget: null, sortOrder: 1e9, active: false });
  }

  const sections = OPS_SECTIONS.map((section) => ({
    section,
    rows: ordered.filter((a) => a.section === section && (byKey.has(a.key) || (a.active && a.weeklyTarget != null))).map((a): ReportRow => {
      const es = byKey.get(a.key) ?? [];
      const md = es.reduce((s, e) => s + mandaysOf(e), 0);
      const withQty = es.filter((e) => e.quantity != null);
      const actual = a.unit === "none" ? null : withQty.reduce((s, e) => s + (e.quantity ?? 0), 0);
      let mdPerHa: number | null = null;
      if (a.unit === "ha") {
        const ha = withQty.reduce((s, e) => s + (e.quantity ?? 0), 0);
        const mdQ = withQty.filter((e) => (e.quantity ?? 0) > 0).reduce((s, e) => s + mandaysOf(e), 0);
        mdPerHa = ha > 0 ? round(mdQ / ha) : null;
      }
      return {
        key: a.key, nameEn: a.nameEn, nameFr: a.nameFr, unit: a.unit,
        target: a.weeklyTarget, targetBasis: a.targetBasis,
        actual: actual == null ? null : round(actual),
        pct: actual != null && a.weeklyTarget ? round(actual / a.weeklyTarget, 4) : null,
        mandays: round(md),
        mdPerHa,
        mdPerHaTarget: a.mdPerHaTarget,
        efficiency: mdPerHa == null || a.mdPerHaTarget == null ? null : mdPerHa <= a.mdPerHaTarget ? "on_target" : "above_target",
        entries: es.length,
        missingQuantity: a.unit === "none" ? 0 : es.length - withQty.length,
      };
    }),
  })).filter((s) => s.rows.length > 0);

  // Plots worked this week, with the last weeding on record up to the week's end.
  const plotWork = new Map<string, PlotWeek>();
  const touch = (siteId: string) => {
    const p = input.plots.get(siteId);
    if (!p) return null;
    let pw = plotWork.get(siteId);
    if (!pw) plotWork.set(siteId, (pw = { siteId, code: p.code, stream: p.stream, work: [], lastWeeding: null }));
    return pw;
  };
  for (const e of input.entries) {
    if (!e.plotSiteId || !inWeek(e.workDate)) continue;
    const pw = touch(e.plotSiteId);
    if (!pw) continue;
    const w = pw.work.find((x) => x.key === e.activityKey);
    if (w) { w.quantity = e.quantity == null ? w.quantity : round((w.quantity ?? 0) + e.quantity); w.mandays = round(w.mandays + mandaysOf(e)); }
    else pw.work.push({ key: e.activityKey, quantity: e.quantity ?? null, mandays: mandaysOf(e) });
  }
  // Last weeding on record (any week up to this one) for every plot worked this week.
  for (const e of input.entries) {
    const pw = e.plotSiteId ? plotWork.get(e.plotSiteId) : undefined;
    if (pw && acts.get(e.activityKey)?.isWeeding && e.workDate <= weekEnd && (!pw.lastWeeding || e.workDate > pw.lastWeeding)) pw.lastWeeding = e.workDate;
  }
  const plots = [...plotWork.values()].sort((a, b) => a.stream.localeCompare(b.stream) || a.code.localeCompare(b.code));

  // Species: baseline plus everything sown after the baseline date, to the week's end.
  const sowing = input.entries.filter((e) => acts.get(e.activityKey)?.needsSpecies && e.workDate <= weekEnd && e.quantity != null);
  const species = [...input.species].filter((s) => s.active || sowing.some((e) => e.speciesKey === s.key)).sort((a, b) => a.sortOrder - b.sortOrder).map((s): SpeciesRow => {
    const after = sowing.filter((e) => e.speciesKey === s.key && (!s.baselineAsOf || e.workDate > s.baselineAsOf));
    const thisWeek = after.filter((e) => inWeek(e.workDate)).reduce((n, e) => n + (e.quantity ?? 0), 0);
    return { key: s.key, name: s.name, speciesGroup: s.speciesGroup, baseline: s.baseline, thisWeek, cumulative: s.baseline + after.reduce((n, e) => n + (e.quantity ?? 0), 0) };
  });
  const known = new Set(input.species.map((s) => s.key));
  const unassignedSown = sowing.filter((e) => inWeek(e.workDate) && (!e.speciesKey || !known.has(e.speciesKey))).reduce((n, e) => n + (e.quantity ?? 0), 0);
  const sownByGroup = { indigenous: { thisWeek: 0, cumulative: 0 }, commercial: { thisWeek: 0, cumulative: 0 }, eucalyptus: { thisWeek: 0, cumulative: 0 }, other: { thisWeek: 0, cumulative: 0 } };
  for (const s of species) { sownByGroup[s.speciesGroup].thisWeek += s.thisWeek; sownByGroup[s.speciesGroup].cumulative += s.cumulative; }

  const daily = ordered.filter((a) => byKey.has(a.key)).map((a) => {
    const es = byKey.get(a.key)!;
    return {
      key: a.key, section: a.section, unit: a.unit,
      values: days.map((d) => {
        if (a.unit === "none") return null;
        const q = es.filter((e) => e.workDate === d && e.quantity != null);
        return q.length ? round(q.reduce((s, e) => s + (e.quantity ?? 0), 0)) : null;
      }),
      mandays: days.map((d) => round(es.filter((e) => e.workDate === d).reduce((s, e) => s + mandaysOf(e), 0))),
    };
  });

  const hseWeek = input.hse.filter((h) => inWeek(h.occurredOn));
  const chem = new Map<string, { item: string; unit: string | null; quantity: number }>();
  for (const h of hseWeek.filter((h) => h.kind === "chemical")) {
    const k = `${h.item}|${h.unit ?? ""}`;
    const c = chem.get(k) ?? { item: h.item, unit: h.unit ?? null, quantity: 0 };
    c.quantity = round(c.quantity + (h.quantity ?? 0));
    chem.set(k, c);
  }

  return {
    weekStart, weekEnd, days, entryCount: week.length,
    labour: { total: round(labour.total), bySection: Object.fromEntries(Object.entries(labour.bySection).map(([k, v]) => [k, round(v)])) as Record<OpsSection, number> },
    sections, plots, species, unassignedSown, sownByGroup, daily, dailyLabour,
    hse: {
      chemicals: [...chem.values()],
      incidents: hseWeek.filter((h) => h.kind === "incident").length,
      challenges: hseWeek.filter((h) => h.kind === "challenge").length,
      openActions: input.hse.filter((h) => h.kind === "corrective_action" && (h.status === "open" || h.status === "in_progress") && h.occurredOn <= weekEnd)
        .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn)),
      items: hseWeek.sort((a, b) => a.occurredOn.localeCompare(b.occurredOn)),
    },
    gaps,
  };
}

/** Merge saved catalogue rows over the defaults: a saved row replaces the default with the same key. */
export function mergeByKey<T extends { key: string }>(defaults: T[], saved: T[]): T[] {
  const out = new Map(defaults.map((d) => [d.key, d]));
  for (const s of saved) out.set(s.key, s);
  return [...out.values()];
}
