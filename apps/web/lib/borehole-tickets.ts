/** Read models for borehole tickets and tasks (web only). */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { roleAssignments, sites, users } from "@eu/db";
import { boreholes, faults } from "@eu/boreholes/db/schema";
import { loadSettings } from "@eu/boreholes/server";
import { ticketStatus, ticketTypesFrom, type TicketStatus, type TicketTypeDef } from "@eu/boreholes";
import { db } from "./http";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyDb = any;

export interface TicketRow {
  id: string;
  siteId: string;
  boreholeCode: string;
  kind: "fault" | "task";
  source: "visit" | "flow_test" | "manual";
  typeKey: string | null;
  description: string;
  severity: "no_water" | "reduced" | "minor" | null;
  taskKey: string | null;
  openedOn: string;
  openedBy: string;
  assigneeId: string | null;
  assignee: string | null;
  dueOn: string | null;
  status: TicketStatus;
  closedOn: string | null;
  closedBy: string | null;
  closedNote: string | null;
  closedInVisit: boolean;
  photos: string[];
}

const UUID = /^[0-9a-f-]{36}$/i;
const SEV = { no_water: 0, reduced: 1, minor: 2 } as const;

/** Open first (overdue, then by due date, then most severe, then newest); closed newest first. */
export function sortTickets(rows: TicketRow[]): TicketRow[] {
  const open = (r: TicketRow) => r.status === "open" || r.status === "overdue";
  return [...rows].sort((a, b) => {
    if (open(a) !== open(b)) return open(a) ? -1 : 1;
    if (!open(a)) return String(b.closedOn).localeCompare(String(a.closedOn));
    if ((a.status === "overdue") !== (b.status === "overdue")) return a.status === "overdue" ? -1 : 1;
    if ((a.dueOn ?? "9") !== (b.dueOn ?? "9")) return (a.dueOn ?? "9").localeCompare(b.dueOn ?? "9");
    const sa = a.severity ? SEV[a.severity] : 3;
    const sb = b.severity ? SEV[b.severity] : 3;
    return sa - sb || b.openedOn.localeCompare(a.openedOn);
  });
}

/** Tickets of one borehole, or of every borehole; `openOnly` leaves out closed ones. */
export async function loadTickets(opts: { siteId?: string; openOnly?: boolean; today: string }): Promise<TicketRow[]> {
  const d = db() as AnyDb;
  const conds = [isNull(faults.voidedAt)];
  if (opts.siteId) conds.push(eq(faults.scopeId, opts.siteId));
  if (opts.openOnly) conds.push(isNull(faults.closedOn));
  const [fs, bhs] = await Promise.all([
    d.select().from(faults).where(and(...conds)),
    d.select({ scopeId: boreholes.scopeId, code: boreholes.code }).from(boreholes).where(isNull(boreholes.voidedAt)),
  ]);
  const code = new Map<string, string>(bhs.map((b: any) => [b.scopeId, b.code]));
  const ids = [...new Set<string>(fs.flatMap((f: any) => [f.createdBy, f.assigneeId, f.closedBy]).filter((x: unknown): x is string => typeof x === "string" && UUID.test(x)))];
  const names = new Map<string, string>(ids.length ? (await d.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids))).map((u: any) => [u.id, u.name]) : []);
  const name = (id: string | null) => (id ? names.get(id) ?? null : null);
  return sortTickets(fs.filter((f: any) => code.has(f.scopeId)).map((f: any): TicketRow => ({
    id: f.id, siteId: f.scopeId, boreholeCode: code.get(f.scopeId)!, kind: f.kind === "task" ? "task" : "fault", source: f.source ?? "visit",
    typeKey: f.typeKey ?? null, description: f.description, severity: f.severity ?? null, taskKey: f.taskKey ?? null,
    openedOn: String(f.openedOn), openedBy: name(f.createdBy) ?? "—", assigneeId: f.assigneeId ?? null, assignee: name(f.assigneeId),
    dueOn: f.dueOn ? String(f.dueOn) : null,
    status: ticketStatus({ closedOn: f.closedOn ? String(f.closedOn) : null, closedOutcome: f.closedOutcome, dueOn: f.dueOn ? String(f.dueOn) : null }, opts.today),
    closedOn: f.closedOn ? String(f.closedOn) : null, closedBy: name(f.closedBy) ?? (f.closedBy ? "—" : null), closedNote: f.closedNote ?? null,
    closedInVisit: !!f.closedByVisitId, photos: f.photos ?? [],
  })));
}

export async function loadTicketTypes(): Promise<TicketTypeDef[]> {
  return ticketTypesFrom((await loadSettings(db())).ticketTypes);
}

const WORK_ROLES = new Set(["system_admin", "programme_manager", "stream_lead", "field_officer"]);

/**
 * People a ticket can be assigned to: active users with a working borehole role (global, the
 * boreholes stream, or a borehole site). Viewers and school roles are left out.
 */
export async function assignableUsers(): Promise<{ id: string; name: string }[]> {
  const d = db() as AnyDb;
  const [us, ras, bs] = await Promise.all([
    d.select({ id: users.id, name: users.name, active: users.active }).from(users),
    d.select().from(roleAssignments),
    d.select({ id: sites.id }).from(sites).where(eq(sites.stream, "boreholes")),
  ]);
  const boreholeSites = new Set<string>(bs.map((s: any) => s.id));
  const ok = new Set<string>(ras.filter((r: any) => WORK_ROLES.has(r.role) && (
    r.scopeType === "global" || (r.scopeType === "stream" && r.scopeValue === "boreholes") || (r.scopeType === "site" && boreholeSites.has(r.scopeValue))
  )).map((r: any) => r.userId));
  return us.filter((u: any) => u.active && ok.has(u.id)).map((u: any) => ({ id: u.id, name: u.name })).sort((a: any, b: any) => a.name.localeCompare(b.name));
}
