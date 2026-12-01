import { PermissionRegistry, platformActions, type UserContext } from "@eu/core";
import { createTestDb } from "@eu/db/testing";
import { EntityRegistry } from "@eu/sync";
import { handlePush } from "@eu/sync/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { boreholeActions } from "../src/actions";
import { boreholeEntities, ticketRule } from "../src/entities";
import { defaultTemplate } from "../src/defaults";
import { addFlowTest, closeTicket, createBorehole, editTicket, loadBoreholes, openTicket, reopenTicket, saveSettings, loadSettings, updateBorehole } from "../src/server";
import { autoTickets, OP_PUMP, OP_TAPS, ticketStatus, ticketTypesFrom } from "../src/tickets";
import { faults } from "../src/db/schema";

const permissions = new PermissionRegistry().register(platformActions).register(boreholeActions);
const entities = new EntityRegistry().register(...boreholeEntities);
const lead: UserContext = { id: "lead", assignments: [{ role: "stream_lead", scope: { type: "stream", stream: "boreholes" } }] };
const pm: UserContext = { id: "pm", assignments: [{ role: "programme_manager", scope: { type: "global" } }] };
const tech: UserContext = { id: "tech", assignments: [{ role: "field_officer", scope: { type: "stream", stream: "boreholes" } }] };

const base = { tasks: defaultTemplate.tasks, results: [], hasTaps: true, openTaskKeys: [], severity: "minor" as const, taskLabel: (t: { label: { en: string } }) => t.label.en, opText: { pump: "Pump", taps: "Taps" } };

describe("autoTickets", () => {
  it("opens tickets for No on pump or taps, and for failed checklist tasks", () => {
    const out = autoTickets({ ...base, operational: { pumpDelivers: false, flowLpm: 0, tankFillsTapsOk: false },
      results: [{ taskKey: "leaks_check", done: true, pass: false, note: "base" }, { taskKey: "panels_clean", done: true, pass: false }] });
    expect(out.map((t) => [t.taskKey, t.severity])).toEqual([[OP_PUMP, "no_water"], [OP_TAPS, "minor"], ["leaks_check", "minor"]]);
    expect(out[2]!.description).toBe("Check for leaks · base");
  });
  it("skips the taps check where there are no taps, and problems that already have an open ticket", () => {
    expect(autoTickets({ ...base, hasTaps: false, operational: { pumpDelivers: true, flowLpm: 10, tankFillsTapsOk: false } })).toEqual([]);
    expect(autoTickets({ ...base, openTaskKeys: [OP_PUMP, null], operational: { pumpDelivers: false, flowLpm: 0, tankFillsTapsOk: true } })).toEqual([]);
  });
  it("status and types", () => {
    expect(ticketStatus({ dueOn: "2026-11-30" }, "2026-12-01")).toBe("overdue");
    expect(ticketStatus({ dueOn: "2026-12-01" }, "2026-12-01")).toBe("open");
    expect(ticketStatus({ closedOn: "2026-12-01", closedOutcome: "cancelled" }, "2026-12-01")).toBe("cancelled");
    expect(ticketTypesFrom(null).length).toBeGreaterThan(3);
  });
});

describe("ticketRule", () => {
  const ins = (fields: Record<string, unknown>) => ({ op: "insert" as const, fields });
  it("lets technicians open automatic faults and close open tickets as done, nothing else", () => {
    expect(ticketRule(ins({ kind: "fault", severity: "minor", source: "visit" }), false, "t")).toBeUndefined();
    expect(ticketRule(ins({ kind: "fault", source: "visit" }), false, "t")).toBe("severity_required");
    expect(ticketRule(ins({ kind: "task", source: "manual" }), false, "t")).toBe("forbidden_field");
    expect(ticketRule(ins({ kind: "fault", severity: "minor", assigneeId: "x" }), false, "t")).toBe("forbidden_field");
    expect(ticketRule(ins({ kind: "task", source: "manual" }), true, "l")).toBeUndefined();
    const upd = (fields: Record<string, unknown>, existing: Record<string, unknown> = { kind: "task", closedOn: null }) => ({ op: "update" as const, fields, existing });
    expect(ticketRule(upd({ closedOn: "2026-12-01", closedOutcome: "done", closedBy: "t", closedByVisitId: "v" }), false, "t")).toBeUndefined();
    expect(ticketRule(upd({ closedOn: "2026-12-01", closedOutcome: "cancelled" }), false, "t")).toBe("forbidden_field");
    expect(ticketRule(upd({ closedOn: "2026-12-01", closedBy: "someone" }), false, "t")).toBe("forbidden_field");
    expect(ticketRule(upd({ closedOn: null }, { kind: "task", closedOn: "2026-11-01" }), false, "t")).toBe("forbidden_field");
    expect(ticketRule(upd({ dueOn: "2026-12-09" }), false, "t")).toBe("forbidden_field");
    expect(ticketRule(upd({ kind: "fault" }), true, "l")).toBe("forbidden_field");
  });
});

describe("tickets on the server", () => {
  let db: any;
  let close: () => Promise<void>;
  beforeEach(async () => ({ db, close } = await createTestDb()));
  afterEach(async () => close());
  const ctx = (user: UserContext) => ({ db, user, deviceId: `web:${user.id}`, permissions, entities, now: () => new Date("2026-12-01T10:00:00Z") });

  it("a flow test with No opens tickets once; leads open, edit, close and reopen; others cannot", async () => {
    const r = await createBorehole(ctx(lead), { code: "BH-1", village: "V" });
    if (!r.ok) throw new Error(r.reason);
    const sid = r.siteId;
    const ft = { testedOn: "2026-12-01", flowLpm: 0, pumpDelivers: false, tankFillsTapsOk: false, undertaker: "Jean" };
    expect((await addFlowTest(ctx(tech), sid, ft, "en")).ok).toBe(true);
    expect((await addFlowTest(ctx(tech), sid, ft, "en")).ok).toBe(true); // same problems: no duplicates
    let rows = await db.select().from(faults);
    expect(rows.map((x: any) => [x.taskKey, x.source, x.severity, x.description]).sort()).toEqual([
      [OP_PUMP, "flow_test", "no_water", "Pump does not deliver water"], [OP_TAPS, "flow_test", "reduced", "Tank does not fill or taps not working"]]);

    // No taps: only the pump problem counts
    await updateBorehole(ctx(lead), sid, { hasTaps: false });

    const task = { kind: "task" as const, typeKey: "spare_parts", description: "Buy a float valve", severity: null, assigneeId: "tech", dueOn: "2026-12-05" };
    expect(await openTicket(ctx(tech), sid, task, "2026-12-01")).toMatchObject({ ok: false, reason: "forbidden_field" });
    expect(await openTicket(ctx(pm), sid, task, "2026-12-01")).toMatchObject({ ok: false });
    const made = await openTicket(ctx(lead), sid, task, "2026-12-01");
    if (!made.ok) throw new Error(made.reason);
    expect(await openTicket(ctx(lead), sid, { ...task, kind: "fault" }, "2026-12-01")).toMatchObject({ ok: false, reason: "severity_required" });

    expect((await editTicket(ctx(tech), sid, made.id, { ...task, dueOn: "2026-12-09" }, "task")).ok).toBe(false);
    expect((await editTicket(ctx(lead), sid, made.id, { ...task, dueOn: "2026-12-09" }, "task")).ok).toBe(true);
    const { rows: list } = await loadBoreholes(db, "2026-12-01", "captured", "2026-12-01");
    expect([list[0]!.openFaults, list[0]!.openTasks]).toEqual([2, 1]);

    expect((await closeTicket(ctx(tech), sid, made.id, "cancelled", null, "2026-12-01")).ok).toBe(false);
    expect((await closeTicket(ctx(tech), sid, made.id, "done", "Fitted", "2026-12-01")).ok).toBe(true);
    rows = await db.select().from(faults);
    const closed = rows.find((x: any) => x.id === made.id);
    expect([closed.closedOutcome, closed.closedNote, closed.closedBy, String(closed.closedOn)]).toEqual(["done", "Fitted", "tech", "2026-12-01"]);
    expect((await reopenTicket(ctx(tech), sid, made.id)).ok).toBe(false);
    expect((await reopenTicket(ctx(lead), sid, made.id)).ok).toBe(true);
  });

  it("a phone visit can open automatic faults and close a ticket offline", async () => {
    const r = await createBorehole(ctx(lead), { code: "BH-2", village: "V" });
    if (!r.ok) throw new Error(r.reason);
    const made = await openTicket(ctx(lead), r.siteId, { kind: "fault", typeKey: "repair", description: "Tap 2", severity: "minor", assigneeId: null, dueOn: null }, "2026-12-01");
    if (!made.ok) throw new Error(made.reason);
    const iso = "2026-12-01T09:00:00.000Z";
    const visitId = crypto.randomUUID();
    const res = await handlePush(ctx(tech), { deviceNow: iso, mutations: [
      { mutationId: crypto.randomUUID(), entity: "boreholes.visit", recordId: visitId, op: "insert", scopeId: r.siteId, deviceTime: iso,
        fields: { visitedOn: "2026-12-01", kind: "repair", results: [], operational: { pumpDelivers: false, flowLpm: null, tankFillsTapsOk: true } } },
      // An old phone (no kind/source) opening a fault
      { mutationId: crypto.randomUUID(), entity: "boreholes.fault", recordId: crypto.randomUUID(), op: "insert", scopeId: r.siteId, deviceTime: iso,
        fields: { openedOn: "2026-12-01", openedByVisitId: visitId, taskKey: OP_PUMP, description: "Pump", severity: "no_water", photos: [] } },
      { mutationId: crypto.randomUUID(), entity: "boreholes.fault", recordId: made.id, op: "update", scopeId: r.siteId, deviceTime: iso,
        fields: { closedOn: "2026-12-01", closedByVisitId: visitId, closedOutcome: "done", closedBy: "tech" } },
    ] });
    expect(res.results.map((x) => x.status)).toEqual(["applied", "applied", "applied"]);
    const rows = await db.select().from(faults);
    expect(rows.find((x: any) => x.taskKey === OP_PUMP)).toMatchObject({ kind: "fault", source: "visit" });
  });

  it("saves the task type list", async () => {
    const types = [{ key: "repair", label: { en: "Repair", fr: "Réparation" }, active: true }];
    expect((await saveSettings(ctx(pm), { ticketTypes: types })).ok).toBe(true);
    expect((await loadSettings(db)).ticketTypes).toEqual(types);
  });
});
