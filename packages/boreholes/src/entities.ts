import { z } from "zod";
import { defineEntity } from "./platform";
import * as t from "./db/schema";
import * as v from "./validation";
import { CRITERIA_KEYS } from "./operational";
import { users } from "@eu/db";
import { inArray } from "drizzle-orm";
import type { EntityChange } from "@eu/sync";

const UUID = /^[0-9a-f-]{36}$/i;
/** Fields a technician may set when closing a ticket during a visit. */
const CLOSE_FIELDS = new Set(["closedOn", "closedByVisitId", "closedOutcome", "closedNote", "closedBy"]);

/**
 * Who may do what with a ticket (pure, so it can be tested on its own):
 * - anyone with boreholes.fault.write opens an automatic fault ticket (from a visit or a flow test);
 * - opening a task or a ticket by hand, assigning it, setting a due date, editing, cancelling or
 *   reopening needs boreholes.ticket.manage;
 * - a technician may close an open ticket as done, in their own name.
 * A fault needs a severity.
 */
export function ticketRule(change: Pick<EntityChange, "op" | "fields" | "existing">, manage: boolean, userId: string): string | undefined {
  const f = change.fields;
  if (change.op === "insert") {
    const kind = f.kind ?? "fault";
    if (kind === "fault" && !f.severity) return "severity_required";
    if (manage) return undefined;
    if (kind === "task" || f.source === "manual" || f.assigneeId || f.dueOn || f.closedOn) return "forbidden_field";
    return undefined;
  }
  const ex = change.existing ?? {};
  if ("kind" in f && f.kind !== ex.kind) return "forbidden_field";
  const kind = ex.kind ?? "fault";
  if (kind === "fault" && "severity" in f && !f.severity) return "severity_required";
  if (manage) return undefined;
  if (Object.keys(f).some((k) => !CLOSE_FIELDS.has(k))) return "forbidden_field";
  if (ex.closedOn) return "forbidden_field";
  if (!f.closedOn || (f.closedOutcome ?? "done") !== "done") return "forbidden_field";
  if (f.closedBy != null && f.closedBy !== userId) return "forbidden_field";
  return undefined;
}

export const boreholeEntities = [
  defineEntity({ name: "boreholes.borehole", stream: "boreholes", siteKinds: ["borehole"], table: t.boreholes, schema: v.boreholeSchema, policy: "field_merge",
    actions: { read: "boreholes.read", write: "boreholes.propose" }, label: { en: "Borehole", fr: "Forage" },
    // Publishing a borehole on the public map is a lead's decision, not a technician's (SEC-7).
    validate: async (ctx, change) => {
      if (!("publicVisible" in change.fields) || ctx.can("boreholes.write")) return undefined;
      const changed = change.op === "insert" ? change.fields.publicVisible === true : change.fields.publicVisible !== change.existing?.publicVisible;
      return changed ? "forbidden_field" : undefined;
    } }),
  defineEntity({ name: "boreholes.visit", stream: "boreholes", siteKinds: ["borehole"], table: t.visits, schema: v.visitSchema, policy: "append_only",
    actions: { read: "boreholes.read", write: "boreholes.visit.write", void: "boreholes.record.void" }, label: { en: "Technician visit", fr: "Visite technique" } }),
  defineEntity({ name: "boreholes.fault", stream: "boreholes", siteKinds: ["borehole"], table: t.faults, schema: v.faultSchema, policy: "lww_history",
    actions: { read: "boreholes.read", write: "boreholes.fault.write" }, label: { en: "Ticket", fr: "Ticket" },
    validate: async (ctx, change) => ticketRule(change, ctx.can("boreholes.ticket.manage"), ctx.user.id),
    // Phones show who a ticket is assigned to.
    decorate: async (tx, records) => {
      const ids = [...new Set(records.map((r) => r.assigneeId).filter((x): x is string => typeof x === "string" && UUID.test(x)))];
      if (!ids.length) return records;
      const found = (await tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids))) as { id: string; name: string }[];
      const name = new Map(found.map((u) => [u.id, u.name]));
      return records.map((r) => (typeof r.assigneeId === "string" && name.has(r.assigneeId) ? { ...r, assigneeName: name.get(r.assigneeId) } : r));
    } }),
  defineEntity({ name: "boreholes.population", stream: "boreholes", siteKinds: ["borehole"], table: t.populationEstimates, schema: v.populationEstimateSchema, policy: "append_only",
    actions: { read: "boreholes.read", write: "boreholes.population.write", void: "boreholes.record.void" }, label: { en: "Population served", fr: "Population desservie" } }),
  defineEntity({ name: "boreholes.template", stream: "boreholes", table: t.maintenanceTemplates, schema: v.templateSchema, policy: "server_authoritative",
    actions: { read: "boreholes.read", write: "boreholes.template.write", configure: "boreholes.template.write" }, label: { en: "Maintenance template", fr: "Modèle d'entretien" } }),
  defineEntity({ name: "boreholes.settings", stream: "boreholes", table: t.boreholeSettings, schema: z.object({ minFlowLpmByPumpKw: z.record(z.string(), z.number().positive().nullable()), maxCheckAgeDays: z.number().int().positive().max(36_500), dueSoonDays: z.number().int().min(0).max(36_500), overdueGraceDays: z.number().int().min(0).max(36_500),
      criteria: z.object({ on: z.partialRecord(z.enum(CRITERIA_KEYS), z.boolean()), waterQualityMaxAgeDays: z.number().int().positive().max(36_500).nullable().optional() }).nullable().optional(),
      ticketTypes: v.ticketTypesSchema.nullable().optional() }), policy: "server_authoritative",
    actions: { read: "boreholes.read", write: "boreholes.settings.write", configure: "boreholes.settings.write" }, label: { en: "Borehole settings", fr: "Paramètres forages" },
    // Which checks count for 1.1.1 is for system administrators only (Roshan, 27 Nov 2026).
    validate: async (ctx, change) => {
      if (!("criteria" in change.fields) || ctx.can("boreholes.criteria.write")) return undefined;
      return JSON.stringify(change.fields.criteria ?? null) === JSON.stringify(change.existing?.criteria ?? null) ? undefined : "forbidden_field";
    } }),
];
