/** Payment periods and outcome indicators: database reads and admin writes (audited). */
import { auditLog, programmeOutcomes, programmePeriodIndicators, programmePeriods, type Db } from "@eu/db";
import { asc, eq } from "drizzle-orm";
import { INDICATORS } from "./indicator-defs";
import type { Period, PeriodIndicator, PeriodStatus } from "./periods-core";

export * from "./periods-core";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = any;

export type Outcome = typeof programmeOutcomes.$inferSelect;

export async function loadPeriods(db: Db): Promise<Period[]> {
  const d = db as AnyDb;
  const [ps, rows] = await Promise.all([
    d.select().from(programmePeriods).orderBy(asc(programmePeriods.n)),
    d.select().from(programmePeriodIndicators),
  ]);
  return (ps as (typeof programmePeriods.$inferSelect)[]).map((p) => ({
    n: p.n, startsOn: p.startsOn, endsOn: p.endsOn, status: p.status as PeriodStatus,
    tpaFrom: p.tpaFrom, tpaTo: p.tpaTo, noteEn: p.noteEn, noteFr: p.noteFr,
    triggerShare: p.triggerShare === null ? null : Number(p.triggerShare), triggerOn: p.triggerOn,
    indicators: Object.fromEntries(
      (rows as (typeof programmePeriodIndicators.$inferSelect)[])
        .filter((r) => r.periodN === p.n)
        .map((r) => [r.code, {
          target: Number(r.target), validated: r.validated === null ? null : Number(r.validated), noteEn: r.noteEn, noteFr: r.noteFr,
          planned: r.plannedForTrigger === null ? null : Number(r.plannedForTrigger),
          progress: r.progress === null ? null : Number(r.progress), progressAsAt: r.progressAsAt, progressNote: r.progressNote, progressEvidenceUrl: r.progressEvidenceUrl,
        }]),
    ),
  }));
}

export async function loadOutcomes(db: Db): Promise<Outcome[]> {
  return (db as AnyDb).select().from(programmeOutcomes).orderBy(asc(programmeOutcomes.sort));
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export interface PeriodInput {
  n: number;
  startsOn: string;
  endsOn: string;
  status: PeriodStatus;
  tpaFrom: string | null;
  tpaTo: string | null;
  noteEn: string | null;
  noteFr: string | null;
  indicators: Record<string, PeriodIndicator>;
}

export type SaveResult = { ok: true } | { ok: false; reason: "dates" | "number" | "overlap" | "not_found" };

/** Checks a period before saving: ordered dates, no overlap with neighbours, non-negative numbers. */
export function checkPeriod(input: PeriodInput, others: Period[]): SaveResult {
  const dates = [input.startsOn, input.endsOn, input.tpaFrom, input.tpaTo].filter((x): x is string => x !== null);
  if (!dates.every((x) => ISO.test(x)) || input.endsOn < input.startsOn) return { ok: false, reason: "dates" };
  if ((input.tpaFrom && input.tpaTo && input.tpaTo < input.tpaFrom) || (!!input.tpaFrom !== !!input.tpaTo)) return { ok: false, reason: "dates" };
  for (const o of others) if (o.n !== input.n && o.startsOn <= input.endsOn && input.startsOn <= o.endsOn) return { ok: false, reason: "overlap" };
  for (const r of Object.values(input.indicators)) {
    if (!Number.isFinite(r.target) || r.target < 0) return { ok: false, reason: "number" };
    if (r.validated !== null && (!Number.isFinite(r.validated) || r.validated < 0)) return { ok: false, reason: "number" };
  }
  return { ok: true };
}

export async function savePeriod(db: Db, input: PeriodInput, userId: string): Promise<SaveResult> {
  const all = await loadPeriods(db);
  const old = all.find((p) => p.n === input.n);
  if (!old) return { ok: false, reason: "not_found" };
  const check = checkPeriod(input, all);
  if (!check.ok) return check;
  await (db as AnyDb).transaction(async (tx: AnyDb) => {
    await tx.update(programmePeriods).set({
      startsOn: input.startsOn, endsOn: input.endsOn, status: input.status, tpaFrom: input.tpaFrom, tpaTo: input.tpaTo,
      noteEn: input.noteEn, noteFr: input.noteFr, updatedBy: userId, updatedAt: new Date(),
    }).where(eq(programmePeriods.n, input.n));
    for (const def of INDICATORS) {
      const x = input.indicators[def.code];
      // Only the assessment fields: the trigger plan and progress are saved by saveProgress.
      const r = { target: x?.target ?? 0, validated: x?.validated ?? null, noteEn: x?.noteEn ?? null, noteFr: x?.noteFr ?? null };
      await tx.insert(programmePeriodIndicators).values({ periodN: input.n, code: def.code, ...r })
        .onConflictDoUpdate({ target: [programmePeriodIndicators.periodN, programmePeriodIndicators.code], set: r });
    }
    await tx.insert(auditLog).values({ entity: "platform.period", recordId: String(input.n), scopeId: "platform", op: "update", userId, oldValues: old, newValues: input });
  });
  return { ok: true };
}

/** Adds the next period, starting the day after the last one ends and lasting a year, with no targets yet. */
export async function addPeriod(db: Db, userId: string): Promise<number> {
  const all = await loadPeriods(db);
  const last = all.at(-1);
  const n = (last?.n ?? 0) + 1;
  const startsOn = last ? addDays(last.endsOn, 1) : new Date().toISOString().slice(0, 10);
  const endsOn = addDays(`${Number(startsOn.slice(0, 4)) + 1}${startsOn.slice(4)}`, -1);
  await (db as AnyDb).transaction(async (tx: AnyDb) => {
    await tx.insert(programmePeriods).values({ n, startsOn, endsOn, status: "open", updatedBy: userId });
    await tx.insert(programmePeriodIndicators).values(INDICATORS.map((d) => ({ periodN: n, code: d.code, target: 0 })));
    await tx.insert(auditLog).values({ entity: "platform.period", recordId: String(n), scopeId: "platform", op: "insert", userId, newValues: { n, startsOn, endsOn } });
  });
  return n;
}

export interface OutcomeInput { code: string; targetEn: string; targetFr: string; reportedEn: string | null; reportedFr: string | null; reportedOn: string | null }

export async function saveOutcome(db: Db, input: OutcomeInput, userId: string): Promise<SaveResult> {
  if (input.reportedOn !== null && !ISO.test(input.reportedOn)) return { ok: false, reason: "dates" };
  const [old] = await (db as AnyDb).select().from(programmeOutcomes).where(eq(programmeOutcomes.code, input.code));
  if (!old) return { ok: false, reason: "not_found" };
  const { code, ...set } = input;
  await (db as AnyDb).transaction(async (tx: AnyDb) => {
    await tx.update(programmeOutcomes).set({ ...set, updatedBy: userId, updatedAt: new Date() }).where(eq(programmeOutcomes.code, code));
    await tx.insert(auditLog).values({ entity: "platform.outcome", recordId: code, scopeId: "platform", op: "update", userId, oldValues: old, newValues: input });
  });
  return { ok: true };
}

export interface ProgressInput {
  n: number;
  /** 0..1 */
  triggerShare: number | null;
  triggerOn: string | null;
  /** Per indicator: units planned by the trigger date; for indicators the app does not measure, units achieved so far. */
  rows: Record<string, { planned: number | null; progress?: number | null; asAt?: string | null; note?: string | null; evidenceUrl?: string | null }>;
}

export type ProgressResult = { ok: true } | { ok: false; reason: "dates" | "number" | "link" | "not_found" };

/** Checks the trigger plan and hand-entered progress: valid dates, non-negative numbers, http(s) links. */
export function checkProgress(input: ProgressInput): ProgressResult {
  if (input.triggerOn !== null && !ISO.test(input.triggerOn)) return { ok: false, reason: "dates" };
  if (input.triggerShare !== null && !(input.triggerShare > 0 && input.triggerShare <= 1)) return { ok: false, reason: "number" };
  for (const r of Object.values(input.rows)) {
    for (const v of [r.planned, r.progress]) if (v !== null && v !== undefined && (!Number.isFinite(v) || v < 0)) return { ok: false, reason: "number" };
    if (r.asAt && !ISO.test(r.asAt)) return { ok: false, reason: "dates" };
    if (r.evidenceUrl && !/^https?:\/\/\S+$/i.test(r.evidenceUrl)) return { ok: false, reason: "link" };
  }
  return { ok: true };
}

/**
 * Saves the trigger plan and the progress entered by hand (system admins and programme managers),
 * with an audit record. Indicators the app measures (`live`) keep no hand-entered progress.
 */
export async function saveProgress(db: Db, input: ProgressInput, live: ReadonlySet<string>, userId: string, today: string): Promise<ProgressResult> {
  const all = await loadPeriods(db);
  const old = all.find((p) => p.n === input.n);
  if (!old) return { ok: false, reason: "not_found" };
  const check = checkProgress(input);
  if (!check.ok) return check;
  await (db as AnyDb).transaction(async (tx: AnyDb) => {
    await tx.update(programmePeriods).set({ triggerShare: input.triggerShare, triggerOn: input.triggerOn, updatedBy: userId, updatedAt: new Date() })
      .where(eq(programmePeriods.n, input.n));
    for (const def of INDICATORS) {
      const r = input.rows[def.code];
      if (!r) continue;
      const was = old.indicators[def.code];
      const manual = !live.has(def.code);
      const progress = manual ? (r.progress ?? null) : null;
      const changed = manual && (progress !== (was?.progress ?? null) || (r.note ?? null) !== (was?.progressNote ?? null) || (r.evidenceUrl ?? null) !== (was?.progressEvidenceUrl ?? null) || (r.asAt ?? null) !== (was?.progressAsAt ?? null));
      const set: Record<string, unknown> = { plannedForTrigger: r.planned };
      if (manual) {
        Object.assign(set, { progress, progressAsAt: progress === null ? null : (r.asAt || today), progressNote: r.note ?? null, progressEvidenceUrl: r.evidenceUrl ?? null });
        if (changed) Object.assign(set, { progressBy: userId, progressAt: new Date() });
      }
      await tx.insert(programmePeriodIndicators).values({ periodN: input.n, code: def.code, target: was?.target ?? 0, ...set })
        .onConflictDoUpdate({ target: [programmePeriodIndicators.periodN, programmePeriodIndicators.code], set });
    }
    await tx.insert(auditLog).values({
      entity: "platform.period_progress", recordId: String(input.n), scopeId: "platform", op: "update", userId,
      oldValues: { triggerShare: old.triggerShare, triggerOn: old.triggerOn, indicators: old.indicators }, newValues: input,
    });
  });
  return { ok: true };
}
