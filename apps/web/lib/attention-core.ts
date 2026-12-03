/**
 * The rules behind the overview's "Needs attention" list and panels (Roshan, 2 Dec 2026).
 * Pure: no database or React, so the rules are unit-tested on their own.
 */

export type Severity = "critical" | "warning" | "info";

/** Agreed thresholds. Change them here, not in the screens. */
export const RULES = {
  /** Attendance: amber below 90 %, red below 80 %. */
  attendance: { amber: 90, red: 80 },
  /**
   * When a class's register counts as late (programme time): morning shift from 17:00 the same day,
   * afternoon shift from 11:00 the next school day (Roshan, 3 Dec 2026).
   */
  registerCutoff: { morning: { hour: 17, nextDay: false }, afternoon: { hour: 11, nextDay: true } },
  /** A pupil absent 3 school days in a row, or 5 of the last 10 school days. */
  chronic: { consecutive: 3, window: 10, inWindow: 5 },
  /** Each borehole is visited every quarter; down 4 days or more is red. */
  borehole: { visitEveryDays: 91, redAfterDaysDown: 4 },
  /** Survival counts 3, 6 and 12 months after planting; amber when due, red 30 days later. */
  survival: { months: [3, 6, 12], redAfterDays: 30, soonDays: 14, earlyDays: 14 },
  /** Weekly forestry report: submitted by Saturday 12:00, signed off by Monday 10:00. */
  weekly: { submitDay: 5, submitHour: 12, signDay: 7, signHour: 10 },
} as const;

export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
export const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const addMonths = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
};

/** Programme local time (UTC+2): the date and the hour. */
export function localNow(now: Date): { date: string; hour: number; minutes: number } {
  const l = new Date(now.getTime() + 2 * 3_600_000);
  return { date: l.toISOString().slice(0, 10), hour: l.getUTCHours(), minutes: l.getUTCHours() * 60 + l.getUTCMinutes() };
}

/* ---------------------------------------------------------------- schools */

export function attendanceBand(pct: number | null): "good" | "amber" | "red" | "none" {
  if (pct === null) return "none";
  return pct < RULES.attendance.red ? "red" : pct < RULES.attendance.amber ? "amber" : "good";
}

/** Monday to Friday school days ending on `to` (inclusive), newest first, within the given ranges. */
export function schoolDaysBack(to: string, n: number, inSession: (date: string) => boolean = () => true, maxLookback = 120): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < n && i < maxLookback; i++) {
    const d = addDays(to, -i);
    const wd = weekday(d);
    if (wd === 0 || wd === 6 || !inSession(d)) continue;
    out.push(d);
  }
  return out;
}

export type Shift = "morning" | "afternoon";

/** The next school day after `from`, or null when none comes within the look-ahead. */
export function nextSchoolDay(from: string, inSession: (date: string) => boolean = () => true, maxLookahead = 120): string | null {
  for (let i = 1; i <= maxLookahead; i++) {
    const d = addDays(from, i);
    const wd = weekday(d);
    if (wd !== 0 && wd !== 6 && inSession(d)) return d;
  }
  return null;
}

/** When the register of `day` for a shift becomes late. */
export function registerDeadline(day: string, shift: Shift, inSession: (date: string) => boolean = () => true): { date: string; hour: number } {
  const c = RULES.registerCutoff[shift];
  return { date: c.nextDay ? (nextSchoolDay(day, inSession) ?? addDays(day, 1)) : day, hour: c.hour };
}

/**
 * The latest school day whose registers for a shift should be in by now: for the morning shift,
 * today from 17:00, else the previous school day; for the afternoon shift, the previous school day
 * from 11:00, else the one before. Null when there is none in session.
 */
export function registerDueDay(now: { date: string; hour: number }, inSession: (date: string) => boolean, shift: Shift = "morning"): string | null {
  for (const day of schoolDaysBack(now.date, 4, inSession)) {
    const dl = registerDeadline(day, shift, inSession);
    if (now.date > dl.date || (now.date === dl.date && now.hour >= dl.hour)) return day;
  }
  return null;
}

/**
 * Chronic absence for one pupil. `days` = the pupil's class's school days with a register taken,
 * newest first (at most the window); `absent` = the dates the pupil was absent.
 */
export function chronicAbsence(days: readonly string[], absent: ReadonlySet<string>): { streak: number; inWindow: number; flagged: boolean } {
  const window = days.slice(0, RULES.chronic.window);
  let streak = 0;
  for (const d of window) {
    if (!absent.has(d)) break;
    streak++;
  }
  const inWindow = window.filter((d) => absent.has(d)).length;
  return { streak, inWindow, flagged: streak >= RULES.chronic.consecutive || inWindow >= RULES.chronic.inWindow };
}

/* -------------------------------------------------------------- boreholes */

export interface VisitLite { visitedOn: string; pumpDelivers: boolean | null; order?: string }
export interface OpenTicketLite { kind: string; severity: string | null; openedOn: string; dueOn: string | null }

/**
 * Is the borehole down, and since when? Down when the latest visit or flow test says the pump does
 * not deliver, or a "no water" fault is open. "Since" = the first of the latest run of failing
 * visits (or the fault's opening date when that is earlier).
 */
export function boreholeDown(visits: readonly VisitLite[], open: readonly OpenTicketLite[], today: string): { down: boolean; since: string | null; days: number; severity: Severity | null } {
  const sorted = [...visits].filter((v) => v.pumpDelivers !== null).sort((a, b) => (a.visitedOn === b.visitedOn ? ((a.order ?? "") < (b.order ?? "") ? -1 : 1) : a.visitedOn < b.visitedOn ? -1 : 1));
  let since: string | null = null;
  for (let i = sorted.length - 1; i >= 0 && sorted[i]!.pumpDelivers === false; i--) since = sorted[i]!.visitedOn;
  const noWater = open.filter((f) => f.kind !== "task" && f.severity === "no_water").map((f) => f.openedOn).sort()[0] ?? null;
  const latestOk = sorted.length > 0 && sorted.at(-1)!.pumpDelivers === true ? sorted.at(-1)!.visitedOn : null;
  // A "no water" ticket opened before the latest good visit is stale; the visit wins.
  const faultSince = noWater && (!latestOk || noWater > latestOk) ? noWater : null;
  const start = [since, faultSince].filter((x): x is string => !!x).sort()[0] ?? null;
  if (!start) return { down: false, since: null, days: 0, severity: null };
  const days = Math.max(0, daysBetween(start, today));
  return { down: true, since: start, days, severity: days >= RULES.borehole.redAfterDaysDown ? "critical" : "warning" };
}

export function visitOverdue(lastVisitOn: string | null, today: string): { overdue: boolean; days: number | null } {
  if (!lastVisitOn) return { overdue: true, days: null };
  const days = daysBetween(lastVisitOn, today);
  return { overdue: days > RULES.borehole.visitEveryDays, days };
}

/* --------------------------------------------------------------- forestry */

export type SurvivalState = "done" | "upcoming" | "due" | "overdue" | "later";

/** The 3-, 6- and 12-month survival counts for a plot planted on `plantedOn`. */
export function survivalCounts(plantedOn: string, visitDates: readonly string[], today: string) {
  return RULES.survival.months.map((months) => {
    const dueOn = addMonths(plantedOn, months);
    const done = visitDates.some((v) => v >= addDays(dueOn, -RULES.survival.earlyDays));
    const late = daysBetween(dueOn, today);
    const state: SurvivalState = done ? "done" : late >= RULES.survival.redAfterDays ? "overdue" : late >= 0 ? "due" : -late <= RULES.survival.soonDays ? "upcoming" : "later";
    return { months, dueOn, state };
  });
}

/** Deadlines for the weekly report of the week starting `monday` (programme local time). */
export function weeklyDeadlines(monday: string) {
  return {
    submitBy: { date: addDays(monday, RULES.weekly.submitDay), hour: RULES.weekly.submitHour },
    signBy: { date: addDays(monday, RULES.weekly.signDay), hour: RULES.weekly.signHour },
  };
}

const passed = (now: { date: string; hour: number }, d: { date: string; hour: number }) => now.date > d.date || (now.date === d.date && now.hour >= d.hour);

export type WeekFlag = { weekStart: string; kind: "not_submitted" | "not_signed" | "submit_soon"; severity: Severity };

/** What a week's report needs now, given its status. */
export function weekFlag(monday: string, status: "draft" | "submitted" | "signed_off", now: { date: string; hour: number }): WeekFlag | null {
  const { submitBy, signBy } = weeklyDeadlines(monday);
  if (status === "signed_off") return null;
  if (status === "submitted") return passed(now, signBy) ? { weekStart: monday, kind: "not_signed", severity: "critical" } : null;
  if (passed(now, submitBy)) return { weekStart: monday, kind: "not_submitted", severity: "critical" };
  // Friday and Saturday morning: the deadline is close.
  if (now.date >= addDays(monday, 4)) return { weekStart: monday, kind: "submit_soon", severity: "warning" };
  return null;
}

/* --------------------------------------------------------------------- EU */

export interface TriggerIndicator {
  code: string;
  unitEur: number;
  /** Period target (additional to earlier validated results). */
  target: number;
  /** Planned by the assessment date (Roshan's plan); null = not planned. */
  planned: number | null;
  /** Achieved in this period: live value less earlier validated results, or the manual figure. */
  achieved: number;
  live: boolean;
  /** Planting stream: judged against the planting season, not a straight line. */
  seasonal: boolean;
}

/** Share of the time from `from` to `to` that has passed on `today`, 0..1. */
export function elapsed(from: string, to: string, today: string): number {
  const total = daysBetween(from, to);
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, daysBetween(from, today) / total));
}

/** Share of the planting season (1 Nov – 31 Mar) between `from` and `to` that has passed on `today`. */
export function seasonElapsed(from: string, to: string, today: string): number {
  const inSeason = (d: string) => {
    const m = Number(d.slice(5, 7));
    return m >= 11 || m <= 3;
  };
  let total = 0, done = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!inSeason(d)) continue;
    total++;
    if (d <= today) done++;
  }
  return total === 0 ? elapsed(from, to, today) : done / total;
}

export type ActivityState = "done" | "on_pace" | "behind" | "lump";

export function triggerProgress(input: { periodStart: string; triggerOn: string; share: number; today: string; indicators: TriggerIndicator[] }) {
  const total = input.indicators.reduce((n, i) => n + i.target * i.unitEur, 0);
  const trigger = Math.round(total * input.share);
  const achieved = input.indicators.reduce((n, i) => n + i.achieved * i.unitEur, 0);
  const timeShare = elapsed(input.periodStart, input.triggerOn, input.today);
  const rows = input.indicators
    .filter((i) => (i.planned ?? 0) > 0 || i.achieved > 0)
    .map((i) => {
      const planned = i.planned ?? 0;
      const expected = i.seasonal ? seasonElapsed(input.periodStart, input.triggerOn, input.today) : timeShare;
      // A handful of big units (a building, a school) cannot be judged by pace.
      const lump = planned > 0 && planned <= 3;
      const state: ActivityState = planned > 0 && i.achieved >= planned ? "done" : lump ? "lump" : i.achieved / Math.max(planned, 1) >= expected ? "on_pace" : "behind";
      return { ...i, planned, expected, state, achievedEur: i.achieved * i.unitEur, toGoEur: Math.max(0, planned - i.achieved) * i.unitEur };
    })
    .sort((a, b) => b.toGoEur - a.toGoEur || a.code.localeCompare(b.code));
  return { total, trigger, achieved, share: trigger > 0 ? achieved / trigger : 0, timeShare, reached: achieved >= trigger, rows };
}
