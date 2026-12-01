/**
 * The weekly forestry report as an Excel workbook: the same sections and order as the report page
 * (a clean layout, not a copy of the old workbook), plus the daily grid, plots, species, HSE, the
 * raw work log and the comments. HSE rows carry no names or incident details.
 */
import { t, type Locale } from "@eu/core/i18n";
import { NARRATIVE_KEYS, type OpsActivity } from "@eu/forestry";
import type { EntryRow, OpsWeekData } from "@eu/forestry/server";
import { fmtDate } from "@/lib/format";
import type { Cell, Sheet } from "@/lib/xlsx";

const h = (v: string): Cell => ({ v, s: "header" });
const b = (v: string | number | null): Cell => ({ v, s: "bold" });

export function weekWorkbook(data: OpsWeekData, locale: Locale, opts: { names: Map<string, string>; exportedOn: string }): Sheet[] {
  const L = (k: string, v?: Record<string, string | number>) => t(locale, `forestry.ops.${k}`, v);
  const r = data.report;
  const acts = new Map(data.catalogue.activities.map((a) => [a.key, a]));
  const name = (key: string) => { const a = acts.get(key); return a ? (locale === "fr" ? a.nameFr : a.nameEn) : key; };
  const unit = (u: string) => (u === "none" ? "" : L(`unit.${u}`));
  const lu = L("lu");
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const range = L("week.range", { from: day(r.weekStart), to: fmtDate(r.days[5]!, locale) });
  const species = new Map(data.catalogue.species.map((s) => [s.key, s.name]));
  const plots = new Map(data.plots.map((p) => [p.siteId, p.code]));
  const status = L(`status.${data.week.status}`) + (data.week.signedOffAt ? ` · ${fmtDate(data.week.signedOffAt, locale)}${data.week.signedOffBy ? ` · ${opts.names.get(data.week.signedOffBy) ?? ""}` : ""}` : "");

  const titleRows = (sheet: string): Cell[][] => [
    [{ v: `${L("title")}: ${sheet}`, s: "title" }],
    [b(range)],
    [{ v: `${L("export.status", { status })} · ${L("export.generated", { date: fmtDate(opts.exportedOn, locale) })}`, s: "muted" }],
    ...(data.changedSinceSignOff ? [[{ v: L("export.changed"), s: "muted" } as Cell]] : []),
    [],
  ];

  // ---- Report
  const pots = r.sections.flatMap((x) => x.rows).find((x) => x.key === "pot_filling");
  const sown = r.sections.flatMap((x) => x.rows).find((x) => x.key === "seed_sowing");
  const report: Cell[][] = [
    ...titleRows(L("export.sheet.report")),
    [h(L("export.headline")), h("")],
    [L("tile.labour"), r.labour.total],
    [L("tile.pots"), pots?.actual ?? 0],
    [L("tile.sown"), sown?.actual ?? 0],
    [L("tile.incidents"), r.hse.incidents],
    [L("tile.open_actions"), r.hse.openActions.length],
    [],
    [h(L("export.labour_section", { lu })), h("")],
    ...(["nursery", "construction", "field", "bamboo", "miombo", "general"] as const).filter((k) => r.labour.bySection[k] > 0).map((k): Cell[] => [L(`section.${k}`), r.labour.bySection[k]]),
    [b(L("col.total")), b(r.labour.total)],
  ];
  for (const sec of r.sections) {
    report.push([], [{ v: `${L(`section.${sec.section}`)} (${r.labour.bySection[sec.section]} ${lu})`, s: "bold" }]);
    report.push([L("col.activity"), L("col.unit"), L("col.target"), L("col.actual"), L("col.pct"), L("col.mandays"), L("col.md_ha"), L("col.md_target"), L("col.efficiency")].map(h));
    for (const x of sec.rows) {
      report.push([
        locale === "fr" ? x.nameFr : x.nameEn, unit(x.unit), x.target, x.actual, x.pct == null ? null : { v: x.pct, s: "pct" }, x.mandays,
        x.mdPerHa, x.mdPerHaTarget, x.efficiency ? L(`efficiency.${x.efficiency}`) : null,
      ]);
    }
  }

  // ---- Daily grid
  const days = r.days.slice(0, 6).concat(r.daily.some((d) => d.mandays[6]! > 0) ? [r.days[6]!] : []);
  const daily: Cell[][] = [
    ...titleRows(L("export.sheet.daily")),
    [L("col.activity"), L("col.unit"), ...days.map(day), L("col.total"), L("col.mandays")].map(h),
    ...r.daily.map((d): Cell[] => {
      const total = d.values.reduce<number | null>((s, v) => (v == null ? s : (s ?? 0) + v), null);
      return [name(d.key), unit(d.unit), ...days.map((_, i) => d.values[i] ?? null), total, d.mandays.reduce((s, v) => s + v, 0)];
    }),
    [],
    [L("daily.labour"), "", ...days.map(day), L("col.total")].map(h),
    ...(["nursery", "construction", "field", "bamboo", "miombo", "general"] as const).filter((k) => r.labour.bySection[k] > 0)
      .map((k): Cell[] => [L(`section.${k}`), "", ...days.map((_, i) => r.dailyLabour[k][i] || null), r.labour.bySection[k]]),
    [b(L("daily.total")), "", ...days.map((_, i) => b((["nursery", "construction", "field", "bamboo", "miombo", "general"] as const).reduce((s, k) => s + r.dailyLabour[k][i]!, 0))), b(r.labour.total)],
  ];

  // ---- Plots
  const plotSheet: Cell[][] = [
    ...titleRows(L("export.sheet.plots")),
    [L("col.plot"), L("col.stream"), L("col.activity"), L("col.quantity"), L("col.unit"), L("col.mandays"), L("col.last_weeded")].map(h),
    ...r.plots.flatMap((p) => p.work.map((w, i): Cell[] => [
      i === 0 ? b(p.code) : "", i === 0 ? L(`section.${p.stream}`) : "", name(w.key), w.quantity, w.quantity == null ? "" : unit(acts.get(w.key)?.unit ?? "none"), w.mandays, i === 0 && p.lastWeeding ? fmtDate(p.lastWeeding, locale) : "",
    ])),
  ];

  // ---- Species
  const speciesSheet: Cell[][] = [
    ...titleRows(L("export.sheet.species")),
    [L("col.species"), L("col.group"), L("col.baseline"), L("col.this_week"), L("col.cumulative")].map(h),
    ...r.species.map((s): Cell[] => [s.name, L(`group.${s.speciesGroup}`), s.baseline, s.thisWeek || null, s.cumulative]),
    ...(r.unassignedSown > 0 ? [[L("species.unassigned"), "", null, r.unassignedSown, null] as Cell[]] : []),
    [],
    ...(["indigenous", "commercial", "eucalyptus", "other"] as const).filter((g) => r.sownByGroup[g].cumulative > 0)
      .map((g): Cell[] => [b(L("species.group_total", { group: L(`group.${g}`) })), "", null, r.sownByGroup[g].thisWeek || null, b(r.sownByGroup[g].cumulative)]),
  ];

  // ---- HSE: this week's items, then corrective actions still open from earlier weeks. No names, no details.
  const hseRows = [...r.hse.items, ...r.hse.openActions.filter((a) => !r.hse.items.some((i) => i.id === a.id))];
  const hse: Cell[][] = [
    ...titleRows(L("export.sheet.hse")),
    [L("col.date"), L("hse.kind_label"), L("hse.item"), L("col.quantity"), L("hse.unit"), L("col.where"), L("hse.status_label"), L("hse.next_step"), L("hse.due"), L("hse.priority_label")].map(h),
    ...hseRows.map((x): Cell[] => [
      fmtDate(x.occurredOn, locale), L(`hse.kind.${x.kind}`), x.item, x.quantity ?? null, x.unit ?? "", x.locationText ?? "", L(`hse.status.${x.status}`),
      { v: x.nextStep ?? "", s: "wrap" }, x.dueOn ? fmtDate(x.dueOn, locale) : "", x.priority ? L(`hse.priority.${x.priority}`) : "",
    ]),
  ];

  // ---- Work log
  const entries: Cell[][] = [
    ...titleRows(L("export.sheet.entries")),
    ...entriesTable(data.entries, data.catalogue.activities, locale, { plots, species, names: opts.names }).map((row, i) => (i === 0 ? row.map((c) => h(String(c ?? ""))) : row)),
  ];

  // ---- Comments
  const narrative = data.week.narrative;
  const comments: Cell[][] = [
    ...titleRows(L("export.sheet.comments")),
    ...(NARRATIVE_KEYS.some((k) => narrative[k])
      ? NARRATIVE_KEYS.filter((k) => narrative[k]).flatMap((k): Cell[][] => [[b(L(`narrative.${k}`))], ...(narrative[k] ?? "").split("\n").filter(Boolean).map((line): Cell[] => [{ v: line, s: "wrap" }]), []])
      : [[{ v: L("export.no_comments"), s: "muted" } as Cell]]),
  ];

  return [
    { name: L("export.sheet.report"), rows: report, widths: [34, 10, 12, 12, 10, 11, 11, 13, 16] },
    { name: L("export.sheet.daily"), rows: daily, widths: [30, 9, ...days.map(() => 12), 12, 11], freezeBelowRow: titleRows("").length + 2 },
    { name: L("export.sheet.plots"), rows: plotSheet, widths: [12, 12, 30, 11, 8, 11, 16] },
    { name: L("export.sheet.species"), rows: speciesSheet, widths: [30, 16, 12, 12, 13] },
    { name: L("export.sheet.hse"), rows: hse, widths: [13, 20, 28, 10, 8, 20, 14, 40, 13, 11] },
    { name: L("export.sheet.entries"), rows: entries, widths: [12, 14, 30, 9, 18, 22, 11, 9, 9, 9, 12, 30, 18], freezeBelowRow: titleRows("").length + 2 },
    { name: L("export.sheet.comments"), rows: comments, widths: [100] },
  ];
}

/** Header plus one row per entry: shared by the workbook's work log and the CSV export. */
export function entriesTable(
  entries: EntryRow[], activities: OpsActivity[], locale: Locale,
  ctx: { plots: Map<string, string>; species: Map<string, string>; names: Map<string, string> },
): (string | number | null)[][] {
  const L = (k: string) => t(locale, `forestry.ops.${k}`);
  const acts = new Map(activities.map((a) => [a.key, a]));
  return [
    [L("col.date"), L("col.section"), L("col.activity"), L("col.plot"), L("col.where"), L("col.species"), L("col.quantity"), L("col.unit"), L("col.workers"), L("col.mandays"), L("col.method"), L("col.note"), L("col.by")],
    ...entries.map((e) => {
      const a = acts.get(e.activityKey);
      return [
        e.workDate, a ? L(`section.${a.section}`) : "", a ? (locale === "fr" ? a.nameFr : a.nameEn) : e.activityKey,
        e.plotSiteId ? (ctx.plots.get(e.plotSiteId) ?? "") : "", e.locationText ?? "", e.speciesKey ? (ctx.species.get(e.speciesKey) ?? e.speciesKey) : "",
        e.quantity ?? null, a && a.unit !== "none" ? L(`unit.${a.unit}`) : "", e.workers ?? null, e.mandays ?? null,
        e.method ? L(`method.${e.method}`) : "", e.note ?? "", ctx.names.get(e.createdBy) ?? "",
      ];
    }),
  ];
}
