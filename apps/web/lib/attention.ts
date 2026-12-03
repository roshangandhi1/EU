/**
 * The overview's "Needs attention" list and its panels (schools, boreholes, forestry, EU trigger).
 * Each item says what is wrong and links to the screen where it is fixed. The rules live in
 * attention-core.ts; this file gathers the data, scoped to what the user may see.
 */
import { and, isNull } from "drizzle-orm";
import { t, type Locale } from "@eu/core/i18n";
import { loadBoreholes } from "@eu/boreholes/server";
import { faults as faultTable, visits as visitTable } from "@eu/boreholes/db/schema";
import { weekStartOf, type ForestryStream } from "@eu/forestry";
import { loadOpsTrends, loadStream } from "@eu/forestry/server";
import { activeOn, classDay, currentYear, dedupeAbsences, enrolmentBalance, formatCdf, levelsOf, loadSchool, type SchoolData } from "@eu/schools";
import type { Principal } from "./auth";
import { db } from "./http";
import { navAccess, type NavAccess } from "./nav";
import { mySchools } from "./schools";
import { loadDashboard } from "./dashboard";
import { INDICATORS } from "./indicator-defs";
import { loadPeriods, pickPeriods } from "./periods";
import {
  addDays, attendanceBand, boreholeDown, chronicAbsence, daysBetween, localNow, registerDueDay, RULES, schoolDaysBack,
  registerDeadline, survivalCounts, triggerProgress, type Shift, visitOverdue, weekFlag, type Severity,
} from "./attention-core";
import { classLabel, studentName } from "@/app/[locale]/(app)/schools/[siteId]/labels";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyDb = any;

export type Stream = "schools" | "boreholes" | "bamboo" | "miombo" | "forestry" | "eu";

export interface AttentionItem {
  id: string;
  severity: Severity;
  stream: Stream;
  /** Where: a school, a borehole, a plot. */
  place: string;
  title: string;
  detail?: string;
  href: string;
  action: string;
  /** Extra links, e.g. the pupils concerned. */
  links?: { label: string; href: string }[];
}

export interface SchoolRow {
  siteId: string;
  name: string;
  href: string;
  pupils: number;
  /** The latest school day with registers due, the due day per shift, and how many classes have theirs. */
  dueDay: string | null;
  dueDays: { morning: string | null; afternoon: string | null };
  shiftsDue: Shift[];
  registersTaken: number;
  registersExpected: number;
  /** Today so far (before 17:00), when today is a school day. */
  today: { taken: number; expected: number } | null;
  attendancePct: number | null;
  attendanceDays: number;
  band: ReturnType<typeof attendanceBand>;
  fees: { due: number; collected: number; pct: number | null; monthly: { due: number; collected: number }; oneOff: { due: number; collected: number } };
  arrearsPupils: number;
  overdue: number;
  chronic: number;
  neverRegistered: number;
}

export interface BoreholePanel {
  total: number;
  working: number;
  down: number;
  downNoTicket: number;
  visitOverdue: number;
  maintenanceOverdue: number;
  ticketsOpen: number;
  ticketsOverdue: number;
}

export interface ForestryPanel {
  stream: "bamboo" | "miombo";
  plots: number;
  planted: number;
  plantedNoRecord: number;
  survivalDue: number;
  survivalOverdue: number;
  survivalSoon: { code: string; href: string; months: number; dueOn: string }[];
}

export interface OpsPanel { week: string; status: "draft" | "submitted" | "signed_off"; entries: number; labour: number; href: string }

export interface TriggerPanel {
  periodN: number;
  startsOn: string;
  triggerOn: string;
  share: number;
  total: number;
  trigger: number;
  achieved: number;
  progress: number;
  timeShare: number;
  reached: boolean;
  rows: { code: string; name: string; unit: string; planned: number; achieved: number; live: boolean; state: string; expected: number; toGoEur: number; asAt: string | null }[];
  /** Hand-entered figures older than 30 days. */
  stale: string[];
  editHref: string | null;
}

export interface Attention {
  access: NavAccess;
  canAct: boolean;
  now: { date: string; hour: number; time: string };
  items: AttentionItem[];
  schools: SchoolRow[] | null;
  boreholes: BoreholePanel | null;
  forestry: ForestryPanel[];
  ops: OpsPanel[] | null;
  trigger: TriggerPanel | null;
}

const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

/** Viewers only look: their buttons say "Open" rather than naming an action. */
export function onlyViews(me: Principal): boolean {
  const roles = me.user.assignments.map((a) => a.role);
  return roles.length > 0 && roles.every((r) => r === "viewer");
}

export async function loadAttention(me: Principal, locale: Locale, nowAt = new Date()): Promise<Attention> {
  const access = navAccess(me);
  const now = localNow(nowAt);
  const today = now.date;
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `act.${k}`, v);
  const b = `/${locale}`;
  const items: AttentionItem[] = [];
  const add = (x: AttentionItem) => items.push(x);

  const [schools, boreholes, bamboo, miombo, ops, trigger] = await Promise.all([
    access.streams.schools ? schoolsPart(me, locale, now, add) : null,
    access.streams.boreholes ? boreholesPart(locale, today, add) : null,
    access.streams.bamboo ? forestryPart("bamboo", locale, today, add) : null,
    access.streams.miombo ? forestryPart("miombo", locale, today, add) : null,
    access.streams.forestry ? opsPart(locale, now, add) : null,
    access.dashboard ? triggerPart(locale, today, access.periods) : null,
  ]);
  if (trigger && trigger.stale.length > 0) {
    const names = trigger.stale.map((code) => `${code} ${trigger.rows.find((x) => x.code === code)?.name ?? ""}`.trim());
    add({
      id: "eu-stale", severity: "info", stream: "eu", place: T("eu.place"), title: T("eu.stale", { n: trigger.stale.length }),
      detail: T("eu.stale_detail"), href: trigger.editHref ?? `${b}/dashboard`, action: T("btn.update"),
      links: names.length > 1 ? names.map((label) => ({ label, href: trigger.editHref ?? `${b}/dashboard` })) : undefined,
    });
  }
  items.sort((x, y) => RANK[x.severity] - RANK[y.severity] || x.stream.localeCompare(y.stream) || x.place.localeCompare(y.place));
  return {
    access, canAct: !onlyViews(me), now: { date: now.date, hour: now.hour, time: `${String(now.hour).padStart(2, "0")}:${String(now.minutes % 60).padStart(2, "0")}` }, items,
    schools, boreholes,
    forestry: [bamboo, miombo].filter((x): x is ForestryPanel => !!x),
    ops, trigger,
  };
}

/* ---------------------------------------------------------------- schools */

function inSessionFor(d: SchoolData) {
  const years = d.years.filter((y) => !y.voidedAt);
  const terms = d.terms.filter((x) => !x.voidedAt);
  return (date: string) => {
    const y = years.find((x) => x.startsOn <= date && date <= x.endsOn);
    if (!y) return false;
    const mine = terms.filter((x) => x.academicYearId === y.id);
    return mine.length === 0 || mine.some((x) => x.startsOn <= date && date <= x.endsOn);
  };
}

async function schoolsPart(me: Principal, locale: Locale, now: { date: string; hour: number }, add: (x: AttentionItem) => void): Promise<SchoolRow[]> {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `act.${k}`, v);
  const tr = (k: string, v?: Record<string, string | number>) => t(locale, `schools.${k}`, v);
  const today = now.date;
  const rows: SchoolRow[] = [];
  for (const s of await mySchools(me)) {
    const d = await loadSchool(db(), s.id);
    if (!d?.school) continue;
    const base = `/${locale}/schools/${s.id}`;
    const inSession = inSessionFor(d);
    const levels = levelsOf(d.school);
    const year = currentYear(d, today);
    const absences = dedupeAbsences(d.absences);
    const classes = d.classes.filter((c) => !c.voidedAt && (!year || c.academicYearId === year.id));
    const label = (id: string) => {
      const c = classes.find((x) => x.id === id);
      return c ? classLabel(c, tr, levels) : "?";
    };
    const withPupils = (date: string) => {
      const roster = activeOn(d.enrolments, date, d.years);
      return [...new Set(roster.map((e) => e.classId))].filter((id) => classes.some((c) => c.id === id));
    };
    const pupils = activeOn(d.enrolments, today, d.years).filter((e) => classes.some((c) => c.id === e.classId)).length;

    // Registers that should be in by now: morning shift by 17:00 the same day, afternoon shift by
    // 11:00 the next school day. Each class is judged on its own shift's latest due day.
    const shiftOf = (id: string): Shift => (classes.find((c) => c.id === id)?.shift === "afternoon" ? "afternoon" : "morning");
    const dueDays = { morning: registerDueDay(now, inSession, "morning"), afternoon: registerDueDay(now, inSession, "afternoon") };
    const expectedPairs = (["morning", "afternoon"] as const).flatMap((sh) => {
      const day = dueDays[sh];
      return day ? withPupils(day).filter((id) => shiftOf(id) === sh).map((id) => ({ id, day, shift: sh })) : [];
    });
    const missing = expectedPairs.filter((x) => !classDay(x.id, x.day, d.enrolments, absences, d.registers, d.years).taken);
    const registersExpected = expectedPairs.length;
    const registersTaken = expectedPairs.length - missing.length;
    const shiftsDue = [...new Set(expectedPairs.map((x) => x.shift))];
    // The day the panel and links point at: the latest day with a register due.
    const dueDay = [dueDays.morning, dueDays.afternoon].filter((x): x is string => !!x).sort().at(-1) ?? null;
    if (missing.length > 0) {
      // Late since today: soon. Late since an earlier day: urgent.
      const urgent = missing.some((x) => registerDeadline(x.day, x.shift, inSession).date < today);
      const oldest = missing.map((x) => x.day).sort()[0]!;
      const days = [...new Set(missing.map((x) => x.day))];
      add({
        id: `reg-${s.id}`, severity: urgent ? "critical" : "warning", stream: "schools", place: s.name,
        title: days.length === 1
          ? T("sch.registers_missing", { n: missing.length, total: registersExpected, date: fmtDay(days[0]!, locale) })
          : T("sch.registers_missing_days", { n: missing.length, total: registersExpected }),
        detail: missing.slice(0, 8).map((x) => (days.length > 1 ? `${label(x.id)} (${fmtDay(x.day, locale)})` : label(x.id))).join(", ")
          + (missing.length > 8 ? ` … +${missing.length - 8}` : "") + (shiftsDue.length > 1 || shiftsDue.includes("afternoon") ? ` · ${T("sch.register_rule")}` : ""),
        href: `${base}/attendance?date=${oldest}&class=${missing[0]!.id}`, action: T("btn.enter_registers"),
      });
    }
    // Today so far, for registers not yet due.
    const isSchoolDay = schoolDaysBack(today, 1, inSession)[0] === today;
    const todayPart = isSchoolDay && dueDays.morning !== today
      ? (() => {
          const ex = withPupils(today);
          return { expected: ex.length, taken: ex.filter((id) => classDay(id, today, d.enrolments, absences, d.registers, d.years).taken).length };
        })()
      : null;

    // Attendance over the last five school days up to the due day.
    const days = dueDay ? schoolDaysBack(dueDay, 5, inSession) : [];
    let enrolled = 0, present = 0, counted = 0;
    for (const day of days) {
      let any = false;
      for (const id of withPupils(day)) {
        const cd = classDay(id, day, d.enrolments, absences, d.registers, d.years);
        if (!cd.taken) continue;
        any = true;
        enrolled += cd.enrolled;
        present += cd.present;
      }
      if (any) counted++;
    }
    const attendancePct = enrolled > 0 ? (present / enrolled) * 100 : null;
    const band = attendanceBand(attendancePct);
    if (band === "red" || band === "amber") {
      add({
        id: `att-${s.id}`, severity: band === "red" ? "critical" : "warning", stream: "schools", place: s.name,
        title: T("sch.attendance_low", { pct: Math.round(attendancePct!), days: counted }),
        detail: T(band === "red" ? "sch.attendance_red" : "sch.attendance_amber"),
        href: `${base}/attendance${dueDay ? `?date=${dueDay}` : ""}`, action: T("btn.see_attendance"),
      });
    }

    // Chronic absence: per pupil, over their class's school days with a register.
    const lookback = dueDay ? schoolDaysBack(dueDay, 30, inSession) : [];
    const registerDays = new Map<string, string[]>();
    for (const r of d.registers) {
      if (r.voidedAt || !lookback.includes(r.date)) continue;
      const list = registerDays.get(r.classId) ?? [];
      if (!list.includes(r.date)) list.push(r.date);
      registerDays.set(r.classId, list);
    }
    const absentBy = new Map<string, Set<string>>();
    for (const a of absences) {
      const set = absentBy.get(a.studentId) ?? new Set<string>();
      set.add(a.date);
      absentBy.set(a.studentId, set);
    }
    const chronic: { id: string; name: string; streak: number; inWindow: number }[] = [];
    if (dueDay) {
      for (const e of activeOn(d.enrolments, dueDay, d.years)) {
        const dates = (registerDays.get(e.classId) ?? []).filter((x) => x >= e.enrolledOn).sort().reverse();
        const r = chronicAbsence(dates, absentBy.get(e.studentId) ?? new Set());
        if (!r.flagged) continue;
        const st = d.students.find((x) => x.id === e.studentId && !x.voidedAt);
        if (st) chronic.push({ id: st.id, name: studentName(st), ...r });
      }
    }
    chronic.sort((x, y) => y.streak - x.streak || y.inWindow - x.inWindow);
    if (chronic.length > 0) {
      add({
        id: `chronic-${s.id}`, severity: "warning", stream: "schools", place: s.name,
        title: T("sch.chronic", { n: chronic.length }),
        detail: T("sch.chronic_rule"),
        href: `${base}/students/${chronic[0]!.id}`, action: chronic.length === 1 ? T("btn.see_pupil") : T("btn.see_first"),
        links: chronic.slice(0, 6).map((c) => ({ label: `${c.name} (${c.streak >= RULES.chronic.consecutive ? T("sch.in_a_row", { n: c.streak }) : T("sch.of_ten", { n: c.inWindow })})`, href: `${base}/students/${c.id}` })),
      });
    }

    // Classes with pupils that have never had a register this year.
    const never = (dueDay ? withPupils(dueDay) : []).filter((id) => !d.registers.some((r) => !r.voidedAt && r.classId === id));
    if (never.length > 0) {
      add({
        id: `never-${s.id}`, severity: "warning", stream: "schools", place: s.name,
        title: T("sch.never", { n: never.length }), detail: never.map(label).join(", "),
        href: `${base}/attendance?date=${dueDay}&class=${never[0]}`, action: T("btn.enter_registers"),
      });
    }

    // Fees due to date (exemptions taken off), split monthly and one-off.
    const recurring = new Set(d.feeItems.filter((f) => f.periodEndsOn).map((f) => f.id));
    const fees = { due: 0, collected: 0, monthly: { due: 0, collected: 0 }, oneOff: { due: 0, collected: 0 } };
    let arrearsPupils = 0, overdue = 0;
    for (const e of activeOn(d.enrolments, today, d.years)) {
      if (!d.students.some((x) => x.id === e.studentId && !x.voidedAt)) continue;
      const bal = enrolmentBalance(d, e, today);
      for (const l of bal.lines) {
        if (l.dueOn > today) continue;
        const part = recurring.has(l.feeItemId) ? fees.monthly : fees.oneOff;
        part.due += l.charged;
        part.collected += l.charged - l.outstanding;
      }
      if (bal.overdue > 0) {
        arrearsPupils++;
        overdue += bal.overdue;
      }
    }
    fees.due = fees.monthly.due + fees.oneOff.due;
    fees.collected = fees.monthly.collected + fees.oneOff.collected;
    const feePct = fees.due > 0 ? (fees.collected / fees.due) * 100 : null;
    if (arrearsPupils > 0) {
      add({
        id: `fees-${s.id}`, severity: "warning", stream: "schools", place: s.name,
        title: T("sch.arrears", { n: arrearsPupils }),
        detail: T("sch.fees_detail", { pct: feePct === null ? "–" : fmtPct(feePct), collected: cdf(fees.collected, locale), due: cdf(fees.due, locale) }),
        href: `${base}/fees#arrears`, action: T("btn.see_arrears"),
      });
    }

    rows.push({
      siteId: s.id, name: s.name, href: base, pupils, dueDay, dueDays, shiftsDue, registersTaken, registersExpected, today: todayPart,
      attendancePct, attendanceDays: counted, band, fees: { ...fees, pct: feePct }, arrearsPupils, overdue, chronic: chronic.length, neverRegistered: never.length,
    });
  }
  return rows;
}

/* -------------------------------------------------------------- boreholes */

async function boreholesPart(locale: Locale, today: string, add: (x: AttentionItem) => void): Promise<BoreholePanel> {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `act.${k}`, v);
  const d = db() as AnyDb;
  const [{ rows }, vs, open] = await Promise.all([
    loadBoreholes(db(), today, "captured", today),
    d.select({ scopeId: visitTable.scopeId, visitedOn: visitTable.visitedOn, operational: visitTable.operational, deviceTime: visitTable.deviceTime }).from(visitTable).where(isNull(visitTable.voidedAt)),
    d.select().from(faultTable).where(and(isNull(faultTable.voidedAt), isNull(faultTable.closedOn))),
  ]);
  const panel: BoreholePanel = { total: rows.length, working: 0, down: 0, downNoTicket: 0, visitOverdue: 0, maintenanceOverdue: 0, ticketsOpen: open.length, ticketsOverdue: 0 };
  for (const r of rows) {
    const href = `/${locale}/boreholes/${r.siteId}`;
    const place = `${r.code} · ${r.village}`;
    const mine = open.filter((f: any) => f.scopeId === r.siteId);
    const visits = vs.filter((v: any) => v.scopeId === r.siteId).map((v: any) => ({
      visitedOn: String(v.visitedOn).slice(0, 10), pumpDelivers: v.operational ? (v.operational.pumpDelivers ?? null) : null,
      order: v.deviceTime instanceof Date ? v.deviceTime.toISOString() : String(v.deviceTime ?? ""),
    }));
    const tickets = mine.map((f: any) => ({ kind: f.kind, severity: f.severity, openedOn: String(f.openedOn).slice(0, 10), dueOn: f.dueOn ? String(f.dueOn).slice(0, 10) : null }));
    // Only boreholes in service are judged on water and visits; planned or drilling ones are not yet.
    const inService = ["commissioned", "handed_over", "operational", "needs_repair", "non_functional"].includes(r.lifecycle) || visits.length > 0;
    const down = boreholeDown(visits, tickets, today);
    if (down.down) {
      panel.down++;
      const noTicket = !mine.some((f: any) => f.kind !== "task");
      if (noTicket) panel.downNoTicket++;
      add({
        id: `bh-down-${r.siteId}`, severity: noTicket ? "critical" : down.severity!, stream: "boreholes", place,
        title: down.days === 0 ? T("bh.down_today") : T("bh.down", { n: down.days }),
        detail: noTicket ? T("bh.no_ticket") : T("bh.has_ticket", { since: fmtDay(down.since!, locale) }),
        href: `${href}#tickets`, action: noTicket ? T("btn.open_ticket") : T("btn.see_ticket"),
      });
    } else if (inService) panel.working++;
    for (const f of mine) {
      const due = f.dueOn ? String(f.dueOn).slice(0, 10) : addDays(String(f.openedOn).slice(0, 10), 7);
      if (due >= today) continue;
      panel.ticketsOverdue++;
      add({
        id: `bh-tk-${f.id}`, severity: "warning", stream: "boreholes", place,
        title: T(f.kind === "task" ? "bh.task_late" : "bh.ticket_late", { n: daysBetween(due, today) }),
        detail: f.description, href: `${href}#tickets`, action: T("btn.see_ticket"),
      });
    }
    if (inService) {
      const v = visitOverdue(r.lastVisitOn, today);
      if (v.overdue) {
        panel.visitOverdue++;
        add({
          id: `bh-visit-${r.siteId}`, severity: "warning", stream: "boreholes", place,
          title: v.days === null ? T("bh.never_visited") : T("bh.visit_late", { n: v.days }),
          detail: T("bh.visit_rule"), href: `${href}#visits`, action: T("btn.see_borehole"),
        });
      }
      if (r.worstDue === "overdue") {
        panel.maintenanceOverdue++;
        const late = r.due.filter((x) => x.status === "overdue").length;
        add({
          id: `bh-mt-${r.siteId}`, severity: "warning", stream: "boreholes", place,
          title: T("bh.maintenance", { n: late }), href: `${href}#schedule`, action: T("btn.see_schedule"),
        });
      }
    }
  }
  return panel;
}

/* --------------------------------------------------------------- forestry */

async function forestryPart(stream: "bamboo" | "miombo", locale: Locale, today: string, add: (x: AttentionItem) => void): Promise<ForestryPanel> {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `act.${k}`, v);
  const { plots, inputs } = await loadStream(db(), stream as ForestryStream);
  const base = `/${locale}/forestry/${stream}`;
  const panel: ForestryPanel = { stream, plots: plots.length, planted: 0, plantedNoRecord: 0, survivalDue: 0, survivalOverdue: 0, survivalSoon: [] };
  const noRecord: { code: string; href: string }[] = [];
  const due: { code: string; href: string; months: number; overdue: boolean }[] = [];
  for (const p of plots) {
    const input = inputs.find((x) => x.siteId === p.siteId);
    const plantings = (input?.plantings ?? []).filter((e) => !e.voidedAt && !e.isGapFilling).map((e) => e.plantedOn).sort();
    const href = `${base}/${p.siteId}`;
    if (plantings.length > 0) panel.planted++;
    if ((p.status === "planted" || p.status === "established") && plantings.length === 0) {
      panel.plantedNoRecord++;
      noRecord.push({ code: p.code, href: `${href}#planting` });
      continue;
    }
    if (plantings.length === 0) continue;
    const visits = (input?.visits ?? []).filter((v) => !v.voidedAt).map((v) => v.visitedOn);
    for (const c of survivalCounts(plantings[0]!, visits, today)) {
      if (c.state === "due" || c.state === "overdue") {
        if (c.state === "due") panel.survivalDue++;
        else panel.survivalOverdue++;
        due.push({ code: p.code, href: `${href}#monitoring`, months: c.months, overdue: c.state === "overdue" });
      } else if (c.state === "upcoming") panel.survivalSoon.push({ code: p.code, href: `${href}#monitoring`, months: c.months, dueOn: c.dueOn });
    }
  }
  const name = T(`stream.${stream}`);
  if (noRecord.length > 0) {
    add({
      id: `${stream}-norecord`, severity: "warning", stream, place: name,
      title: T("fo.no_record", { n: noRecord.length }), detail: T("fo.no_record_detail"),
      href: noRecord[0]!.href, action: T("btn.add_planting"),
      links: noRecord.slice(0, 8).map((x) => ({ label: x.code, href: x.href })),
    });
  }
  if (due.length > 0) {
    const overdue = due.some((x) => x.overdue);
    add({
      id: `${stream}-survival`, severity: overdue ? "critical" : "warning", stream, place: name,
      title: T("fo.survival", { n: due.length }), detail: T(overdue ? "fo.survival_late" : "fo.survival_rule"),
      href: due[0]!.href, action: T("btn.see_plot"),
      links: due.slice(0, 8).map((x) => ({ label: T("fo.count_label", { code: x.code, m: x.months }), href: x.href })),
    });
  }
  panel.survivalSoon.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  return panel;
}

async function opsPart(locale: Locale, now: { date: string; hour: number }, add: (x: AttentionItem) => void): Promise<OpsPanel[]> {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `act.${k}`, v);
  const thisMonday = weekStartOf(now.date);
  const lastMonday = addDays(thisMonday, -7);
  const weeks = await loadOpsTrends(db(), lastMonday, thisMonday);
  const out: OpsPanel[] = [];
  for (const monday of [lastMonday, thisMonday]) {
    const w = weeks.find((x) => x.weekStart === monday);
    const status = w?.status ?? "draft";
    const entries = w?.entries ?? 0;
    const href = `/${locale}/forestry/operations?week=${monday}`;
    // Working days Monday to Saturday that have passed (today counts from 17:00).
    const expected = [0, 1, 2, 3, 4, 5].map((i) => addDays(monday, i)).filter((x) => x < now.date || (x === now.date && now.hour >= 17));
    out.push({ week: monday, status, entries, labour: w?.labour ?? 0, href });
    const flag = weekFlag(monday, status, now);
    if (flag && (entries > 0 || flag.kind !== "submit_soon")) {
      add({
        id: `ops-${flag.kind}-${monday}`, severity: flag.severity, stream: "forestry", place: T("ops.place"),
        title: T(`ops.${flag.kind}`, { week: fmtDay(monday, locale) }),
        detail: T(flag.kind === "not_signed" ? "ops.sign_rule" : "ops.submit_rule"),
        href, action: T(flag.kind === "not_signed" ? "btn.sign_off" : "btn.submit"),
      });
    }
    if (monday === thisMonday && entries === 0 && expected.length >= 2) {
      add({
        id: `ops-gap-${monday}`, severity: "info", stream: "forestry", place: T("ops.place"),
        title: T("ops.no_work", { n: expected.length }), href: `/${locale}/forestry/operations/daily?week=${monday}`, action: T("btn.log_work"),
      });
    }
  }
  return out;
}

/* --------------------------------------------------------------------- EU */

/** Indicators the app measures; the rest are entered by hand on the period page. */
export const LIVE_FOR_TRIGGER = new Set(["1.1.1", "2.1.1", "2.2.1"]);

async function triggerPart(locale: Locale, today: string, canEdit: boolean): Promise<TriggerPanel | null> {
  const periods = await loadPeriods(db());
  const { next } = pickPeriods(periods);
  if (!next || !next.triggerShare || !next.triggerOn) return null;
  const rows = await loadDashboard(today, "captured", today);
  const earlier = (code: string) => periods.filter((p) => p.n < next.n).reduce((n, p) => n + (p.indicators[code]?.validated ?? p.indicators[code]?.target ?? 0), 0);
  const indicators = INDICATORS.map((def) => {
    const r = next.indicators[def.code];
    const live = LIVE_FOR_TRIGGER.has(def.code);
    const measured = rows.find((x) => x.code === def.code)?.value ?? 0;
    const achieved = live ? Math.max(0, round2(measured - earlier(def.code))) : (r?.progress ?? 0);
    return { code: def.code, unitEur: def.unitEur, target: r?.target ?? 0, planned: r?.planned ?? null, achieved, live, seasonal: def.code === "2.1.1" || def.code === "2.2.1" };
  });
  const p = triggerProgress({ periodStart: next.startsOn, triggerOn: next.triggerOn, share: next.triggerShare, today, indicators });
  const name = (code: string) => t(locale, `dashboard.name.i${code.replaceAll(".", "")}`);
  const unit = (code: string) => t(locale, `act.unit.${INDICATORS.find((i) => i.code === code)!.unitKey}`);
  const stale = INDICATORS.filter((d) => !LIVE_FOR_TRIGGER.has(d.code) && (next.indicators[d.code]?.planned ?? 0) > 0)
    .filter((d) => {
      const at = next.indicators[d.code]?.progressAsAt;
      return !at || daysBetween(at, today) > 30;
    }).map((d) => d.code);
  return {
    periodN: next.n, startsOn: next.startsOn, triggerOn: next.triggerOn, share: next.triggerShare, total: p.total, trigger: p.trigger, achieved: p.achieved,
    progress: p.share, timeShare: p.timeShare, reached: p.reached,
    rows: p.rows.map((r) => ({ code: r.code, name: name(r.code), unit: unit(r.code), planned: r.planned, achieved: r.achieved, live: r.live, state: r.state, expected: r.expected, toGoEur: r.toGoEur, asAt: r.live ? null : (next.indicators[r.code]?.progressAsAt ?? null) })),
    stale,
    editHref: canEdit ? `/${locale}/admin/periods/${next.n}#progress` : null,
  };
}

/* ---------------------------------------------------------------- helpers */

const round2 = (n: number) => Math.round(n * 100) / 100;
const intl = (l: Locale) => (l === "fr" ? "fr-FR" : "en-GB");
export const fmtDay = (iso: string, l: Locale) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(intl(l), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const fmtPct = (n: number) => (n > 0 && n < 1 ? "<1%" : `${Math.round(n)}%`);
export const cdf = (n: number, l: Locale) => formatCdf(n, l);
