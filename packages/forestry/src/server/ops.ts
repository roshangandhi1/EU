/**
 * Forestry operations log: database reads, writes through the sync engine, and the week workflow
 * (narrative, submit, sign-off, reopen), which is web-only and audited.
 */
import { auditLog, sites, type Db } from "@eu/db";
import { handlePush } from "@eu/sync/server";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { opsActivities, opsEntries, opsHse, opsSpecies, opsWeeks, plots } from "../db/schema";
import { defaultOpsActivities, defaultOpsSpecies } from "../ops/defaults";
import { addDays, buildWeekReport, mergeByKey, type OpsWeekReport, type OpsWeekSnapshot } from "../ops/report";
import type { OpsActivity, OpsEntry, OpsHse, OpsSpecies } from "../ops/types";
import { buildTrends, plotWeeding, type PlotWeeding, type TrendWeek } from "../ops/trends";
import { NARRATIVE_KEYS } from "../ops/types";
import { OPS } from "../ops/access";
import type { ServerCtx } from "./index";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyDb = any;

export type Saved<T> = T & { id?: string };

export interface OpsCatalogue {
  activities: Saved<OpsActivity>[];
  species: Saved<OpsSpecies>[];
}

const num = (v: unknown) => (v == null ? null : Number(v));

/** The activity catalogue and species list: saved rows over the built-in defaults. */
export async function loadOpsCatalogue(db: Db): Promise<OpsCatalogue> {
  const d = db as AnyDb;
  const acts = await d.select().from(opsActivities).where(isNull(opsActivities.voidedAt));
  const spp = await d.select().from(opsSpecies).where(isNull(opsSpecies.voidedAt));
  const activities = mergeByKey<Saved<OpsActivity>>(defaultOpsActivities, acts.map((r: any) => ({
    id: r.id, key: r.key, nameEn: r.nameEn, nameFr: r.nameFr, section: r.section, unit: r.unit, location: r.location, plotStream: r.plotStream,
    needsSpecies: r.needsSpecies, asksMethod: r.asksMethod, isWeeding: r.isWeeding, weeklyTarget: num(r.weeklyTarget), targetBasis: r.targetBasis,
    mdPerHaTarget: num(r.mdPerHaTarget), sortOrder: r.sortOrder, active: r.active,
  }))).sort((a, b) => a.sortOrder - b.sortOrder);
  const species = mergeByKey<Saved<OpsSpecies>>(defaultOpsSpecies, spp.map((r: any) => ({
    id: r.id, key: r.key, name: r.name, speciesGroup: r.speciesGroup, baseline: r.baseline, baselineAsOf: r.baselineAsOf, sortOrder: r.sortOrder, active: r.active,
  }))).sort((a, b) => a.sortOrder - b.sortOrder);
  return { activities, species };
}

export interface PlotOption { siteId: string; code: string; stream: "bamboo" | "miombo" }

/** Active bamboo and miombo plots, for picking where work was done. */
export async function loadOpsPlots(db: Db): Promise<PlotOption[]> {
  const rows = await (db as AnyDb).select({ siteId: plots.scopeId, code: plots.code, stream: plots.stream })
    .from(plots).innerJoin(sites, eq(sites.id, plots.scopeId))
    .where(and(isNull(plots.voidedAt), eq(sites.active, true)))
    .orderBy(asc(plots.stream), asc(plots.code));
  return rows;
}

export type EntryRow = OpsEntry & { createdBy: string; deviceId: string; fieldVersions: Record<string, number> };
export type HseRow = OpsHse & { fieldVersions: Record<string, number> };

const toEntry = (r: any): EntryRow => ({
  id: r.id, workDate: r.workDate, activityKey: r.activityKey, plotSiteId: r.plotSiteId, locationText: r.locationText, speciesKey: r.speciesKey,
  quantity: num(r.quantity), workers: r.workers, mandays: num(r.mandays), method: r.method, note: r.note,
  createdBy: r.createdBy, deviceId: r.deviceId, fieldVersions: r.fieldVersions ?? {},
});
const toHse = (r: any): HseRow => ({
  id: r.id, occurredOn: r.occurredOn, kind: r.kind, item: r.item, quantity: num(r.quantity), unit: r.unit, mandays: num(r.mandays),
  locationText: r.locationText, status: r.status, details: r.details, nextStep: r.nextStep, dueOn: r.dueOn, priority: r.priority,
  fieldVersions: r.fieldVersions ?? {},
});

export interface OpsWeekState {
  weekStart: string;
  status: "draft" | "submitted" | "signed_off";
  narrative: Record<string, string>;
  submittedBy: string | null;
  submittedAt: Date | null;
  signedOffBy: string | null;
  signedOffAt: Date | null;
  snapshot: OpsWeekSnapshot | null;
}

export interface OpsWeekData {
  catalogue: OpsCatalogue;
  plots: PlotOption[];
  report: OpsWeekReport;
  entries: EntryRow[];
  hse: HseRow[];
  week: OpsWeekState;
  /** The week was signed off and its figures have changed since. */
  changedSinceSignOff: boolean;
}

export async function loadWeekState(db: Db, weekStart: string): Promise<OpsWeekState> {
  const [w] = await (db as AnyDb).select().from(opsWeeks).where(eq(opsWeeks.weekStart, weekStart));
  return w
    ? { weekStart, status: w.status, narrative: w.narrative ?? {}, submittedBy: w.submittedBy, submittedAt: w.submittedAt, signedOffBy: w.signedOffBy, signedOffAt: w.signedOffAt, snapshot: w.snapshot ?? null }
    : { weekStart, status: "draft", narrative: {}, submittedBy: null, submittedAt: null, signedOffBy: null, signedOffAt: null, snapshot: null };
}

/** Everything the weekly report page needs for one week. */
export async function loadOpsWeek(db: Db, weekStart: string): Promise<OpsWeekData> {
  const d = db as AnyDb;
  const weekEnd = addDays(weekStart, 6);
  const [catalogue, plotList, entryRows, hseRows, week] = await Promise.all([
    loadOpsCatalogue(db),
    loadOpsPlots(db),
    d.select().from(opsEntries).where(and(isNull(opsEntries.voidedAt), lte(opsEntries.workDate, weekEnd))).orderBy(asc(opsEntries.workDate), asc(opsEntries.serverTime)),
    d.select().from(opsHse).where(and(isNull(opsHse.voidedAt), lte(opsHse.occurredOn, weekEnd))).orderBy(asc(opsHse.occurredOn)),
    loadWeekState(db, weekStart),
  ]);
  const all: EntryRow[] = entryRows.map(toEntry);
  const hseAll: HseRow[] = hseRows.map(toHse);
  const report = buildWeekReport({
    weekStart, activities: catalogue.activities, species: catalogue.species, entries: all, hse: hseAll,
    plots: new Map(plotList.map((p: PlotOption) => [p.siteId, { code: p.code, stream: p.stream }])),
  });
  const changedSinceSignOff = week.status === "signed_off" && !!week.snapshot && !sameFigures(week.snapshot, report);
  return {
    catalogue, plots: plotList, report, week, changedSinceSignOff,
    entries: all.filter((e) => e.workDate >= weekStart),
    hse: hseAll.filter((h) => h.occurredOn >= weekStart || ((h.kind === "corrective_action") && (h.status === "open" || h.status === "in_progress"))),
  };
}

/** Stable JSON: keys sorted at every level (jsonb does not keep key order), undefined dropped. */
function canonical(v: unknown): string {
  const sort = (x: any): any => (Array.isArray(x) ? x.map(sort) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x);
  return JSON.stringify(sort(JSON.parse(JSON.stringify(v))));
}

/** Do two reports carry the same figures? (narrative and timestamps aside) */
export function sameFigures(a: OpsWeekReport, b: OpsWeekReport): boolean {
  const strip = (r: OpsWeekReport) => canonical({ l: r.labour, s: r.sections, p: r.plots, sp: r.species, u: r.unassignedSown, d: r.daily, h: { ...r.hse, openActions: r.hse.openActions.map((x) => x.id), items: r.hse.items.map((x) => [x.id, x.status, x.quantity]) } });
  return strip(a) === strip(b);
}

/** The Monday of the latest week up to this one with logged work, else this week's Monday. */
export async function latestWeekWithWork(db: Db, thisMonday: string): Promise<string> {
  const [r] = await (db as AnyDb).select({ d: sql<string | null>`max(${opsEntries.workDate})` }).from(opsEntries)
    .where(and(isNull(opsEntries.voidedAt), lte(opsEntries.workDate, addDays(thisMonday, 6))));
  if (!r?.d) return thisMonday;
  const last = String(r.d).slice(0, 10);
  const dow = new Date(`${last}T00:00:00Z`).getUTCDay();
  return addDays(last, -((dow + 6) % 7));
}

/** Weekly series from `fromWeek` to `toWeek`, with each week's status. */
export async function loadOpsTrends(db: Db, fromWeek: string, toWeek: string): Promise<(TrendWeek & { status: OpsWeekState["status"] })[]> {
  const d = db as AnyDb;
  const [catalogue, rows, weeks] = await Promise.all([
    loadOpsCatalogue(db),
    d.select().from(opsEntries).where(and(isNull(opsEntries.voidedAt), gte(opsEntries.workDate, fromWeek), lte(opsEntries.workDate, addDays(toWeek, 6)))),
    d.select({ weekStart: opsWeeks.weekStart, status: opsWeeks.status }).from(opsWeeks).where(and(gte(opsWeeks.weekStart, fromWeek), lte(opsWeeks.weekStart, toWeek))),
  ]);
  const status = new Map<string, OpsWeekState["status"]>(weeks.map((w: any) => [String(w.weekStart).slice(0, 10), w.status]));
  return buildTrends({ activities: catalogue.activities, entries: rows.map(toEntry), fromWeek, toWeek }).map((t) => ({ ...t, status: status.get(t.weekStart) ?? "draft" }));
}

/** Last weeding for each given plot, as of `today`. */
export async function loadPlotWeeding(db: Db, plotIds: string[], today: string): Promise<Map<string, PlotWeeding>> {
  if (plotIds.length === 0) return new Map();
  const d = db as AnyDb;
  const { activities } = await loadOpsCatalogue(db);
  const keys = activities.filter((a) => a.isWeeding).map((a) => a.key);
  const rows = keys.length
    ? await d.select({ id: opsEntries.id, workDate: opsEntries.workDate, activityKey: opsEntries.activityKey, plotSiteId: opsEntries.plotSiteId })
      .from(opsEntries).where(and(isNull(opsEntries.voidedAt), inArray(opsEntries.activityKey, keys), inArray(opsEntries.plotSiteId, plotIds)))
    : [];
  return plotWeeding(activities, rows.map((r: any) => ({ ...r, workDate: String(r.workDate).slice(0, 10) })), plotIds, today);
}

/** Work logged on one plot, newest first. */
export async function loadPlotWork(db: Db, siteId: string, limit = 50): Promise<{ entries: EntryRow[]; activities: Saved<OpsActivity>[] }> {
  const d = db as AnyDb;
  const [{ activities }, rows] = await Promise.all([
    loadOpsCatalogue(db),
    d.select().from(opsEntries).where(and(isNull(opsEntries.voidedAt), eq(opsEntries.plotSiteId, siteId))).orderBy(desc(opsEntries.workDate), desc(opsEntries.serverTime)).limit(limit),
  ]);
  return { entries: rows.map(toEntry), activities };
}

/** The most recent signed-off week, with its frozen figures. */
export async function latestSignedOffWeek(db: Db): Promise<OpsWeekState | null> {
  const [w] = await (db as AnyDb).select().from(opsWeeks).where(eq(opsWeeks.status, "signed_off")).orderBy(desc(opsWeeks.weekStart)).limit(1);
  return w ? loadWeekState(db, String(w.weekStart).slice(0, 10)) : null;
}

/** Live entries between two dates, inclusive, for the CSV export. */
export async function loadOpsEntriesBetween(db: Db, from: string, to: string): Promise<EntryRow[]> {
  const rows = await (db as AnyDb).select().from(opsEntries).where(and(isNull(opsEntries.voidedAt), gte(opsEntries.workDate, from), lte(opsEntries.workDate, to)))
    .orderBy(asc(opsEntries.workDate), asc(opsEntries.serverTime));
  return rows.map(toEntry);
}

// ---------------------------------------------------------------------------------------------
// Writes through the sync engine (same rules as the phone)
// ---------------------------------------------------------------------------------------------

export type OpsWriteResult = { ok: true; id: string } | { ok: false; reason: string };

async function push(ctx: ServerCtx, entity: string, op: "insert" | "update" | "void", recordId: string, fields: Record<string, unknown>, baseVersions?: Record<string, number>, voidReason?: string): Promise<OpsWriteResult> {
  const now = (ctx.now?.() ?? new Date()).toISOString();
  const res = await handlePush(ctx as any, {
    deviceNow: now,
    mutations: [{
      mutationId: randomUUID(), entity, recordId, op, scopeId: "forestry", deviceTime: now,
      ...(op === "void" ? { voidReason: voidReason ?? "Deleted on the web" } : { fields }),
      ...(baseVersions ? { baseFieldVersions: baseVersions } : {}),
    } as any],
  });
  const r = res.results[0]!;
  if (r.status === "applied" || r.status === "duplicate") return { ok: true, id: recordId };
  return { ok: false, reason: r.status === "partial" ? "conflict" : (r.reason ?? r.status) };
}

export const saveOpsEntry = (ctx: ServerCtx, fields: Record<string, unknown>, id?: string, baseVersions?: Record<string, number>) =>
  push(ctx, "forestry.ops_entry", id ? "update" : "insert", id ?? randomUUID(), fields, id ? baseVersions : undefined);
export const voidOpsEntry = (ctx: ServerCtx, id: string, reason?: string) => push(ctx, "forestry.ops_entry", "void", id, {}, undefined, reason);
export const saveOpsHse = (ctx: ServerCtx, fields: Record<string, unknown>, id?: string, baseVersions?: Record<string, number>) =>
  push(ctx, "forestry.ops_hse", id ? "update" : "insert", id ?? randomUUID(), fields, id ? baseVersions : undefined);
export const voidOpsHse = (ctx: ServerCtx, id: string, reason?: string) => push(ctx, "forestry.ops_hse", "void", id, {}, undefined, reason);

/** Save a catalogue row (activity or species). Editing a built-in default creates its saved row. */
export async function saveCatalogueRow(ctx: ServerCtx, kind: "activity" | "species", fields: Record<string, unknown>, id?: string): Promise<OpsWriteResult> {
  const entity = kind === "activity" ? "forestry.ops_activity" : "forestry.ops_species";
  return push(ctx, entity, id ? "update" : "insert", id ?? randomUUID(), fields);
}

// ---------------------------------------------------------------------------------------------
// Week workflow (web only)
// ---------------------------------------------------------------------------------------------

export type WeekResult = { ok: true } | { ok: false; reason: "forbidden" | "signed_off" | "not_submitted" | "invalid" };

function cleanNarrative(n: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of NARRATIVE_KEYS) {
    const v = n[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 4000);
  }
  return out;
}

async function upsertWeek(db: Db, weekStart: string, userId: string, set: Record<string, unknown>, audit: { op: string; old?: unknown; new?: unknown; note?: string }) {
  await (db as AnyDb).transaction(async (tx: AnyDb) => {
    await tx.insert(opsWeeks).values({ weekStart, updatedBy: userId, updatedAt: new Date(), ...set })
      .onConflictDoUpdate({ target: opsWeeks.weekStart, set: { ...set, updatedBy: userId, updatedAt: new Date() } });
    await tx.insert(auditLog).values({ entity: "forestry.ops_week", recordId: weekStart, scopeId: "forestry", op: audit.op, userId, oldValues: audit.old ?? null, newValues: audit.new ?? null, note: audit.note ?? null });
  });
}

export async function saveNarrative(ctx: ServerCtx, weekStart: string, narrative: Record<string, unknown>): Promise<WeekResult> {
  if (!ctx.permissions.can(ctx.user, OPS.write, { stream: "forestry" })) return { ok: false, reason: "forbidden" };
  const w = await loadWeekState(ctx.db, weekStart);
  if (w.status === "signed_off") return { ok: false, reason: "signed_off" };
  const clean = cleanNarrative(narrative);
  await upsertWeek(ctx.db, weekStart, ctx.user.id, { narrative: clean }, { op: "update", old: w.narrative, new: clean, note: "narrative" });
  return { ok: true };
}

export async function submitWeek(ctx: ServerCtx, weekStart: string): Promise<WeekResult> {
  if (!ctx.permissions.can(ctx.user, OPS.submit, { stream: "forestry" })) return { ok: false, reason: "forbidden" };
  const w = await loadWeekState(ctx.db, weekStart);
  if (w.status === "signed_off") return { ok: false, reason: "signed_off" };
  await upsertWeek(ctx.db, weekStart, ctx.user.id, { status: "submitted", submittedBy: ctx.user.id, submittedAt: ctx.now?.() ?? new Date() }, { op: "update", note: "submitted" });
  return { ok: true };
}

/** Freeze the week's figures and narrative. Leads may sign off a draft week directly. */
export async function signOffWeek(ctx: ServerCtx, weekStart: string): Promise<WeekResult> {
  if (!ctx.permissions.can(ctx.user, OPS.signoff, { stream: "forestry" })) return { ok: false, reason: "forbidden" };
  const data = await loadOpsWeek(ctx.db, weekStart);
  if (data.week.status === "signed_off" && !data.changedSinceSignOff) return { ok: false, reason: "signed_off" };
  const snapshot: OpsWeekSnapshot = { ...data.report, narrative: data.week.narrative };
  const at = ctx.now?.() ?? new Date();
  await upsertWeek(ctx.db, weekStart, ctx.user.id, { status: "signed_off", signedOffBy: ctx.user.id, signedOffAt: at, snapshot },
    { op: "update", note: data.week.status === "signed_off" ? "signed off again after changes" : "signed off", new: { labour: snapshot.labour, entries: snapshot.entryCount } });
  return { ok: true };
}

export async function reopenWeek(ctx: ServerCtx, weekStart: string): Promise<WeekResult> {
  if (!ctx.permissions.can(ctx.user, OPS.signoff, { stream: "forestry" })) return { ok: false, reason: "forbidden" };
  const w = await loadWeekState(ctx.db, weekStart);
  if (w.status !== "signed_off") return { ok: false, reason: "invalid" };
  await upsertWeek(ctx.db, weekStart, ctx.user.id, { status: "draft" }, { op: "update", note: "reopened" });
  return { ok: true };
}
