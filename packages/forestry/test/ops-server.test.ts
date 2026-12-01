import { PermissionRegistry, platformActions, type UserContext } from "@eu/core";
import { createTestDb } from "@eu/db/testing";
import { EntityRegistry } from "@eu/sync";
import { handlePush } from "@eu/sync/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { forestryActions } from "../src/actions";
import { forestryEntities } from "../src/entities";
import { loadOpsCatalogue, loadOpsWeek, reopenWeek, saveCatalogueRow, saveNarrative, saveOpsEntry, saveOpsHse, signOffWeek, submitWeek, voidOpsEntry } from "../src/server";

const permissions = new PermissionRegistry().register(platformActions).register(forestryActions);
const entities = new EntityRegistry().register(...forestryEntities);
const lesley: UserContext = { id: "lesley", assignments: [{ role: "field_officer", scope: { type: "stream", stream: "forestry" } }] };
const manager: UserContext = { id: "fm", assignments: [{ role: "stream_lead", scope: { type: "stream", stream: "forestry" } }] };
const viewer: UserContext = { id: "v", assignments: [{ role: "viewer", scope: { type: "global" } }] };
const bambooOfficer: UserContext = { id: "b", assignments: [{ role: "field_officer", scope: { type: "stream", stream: "bamboo" } }] };

let db: any;
let close: () => Promise<void>;
beforeEach(async () => ({ db, close } = await createTestDb()));
afterEach(async () => close());
const ctx = (user: UserContext) => ({ db, user, deviceId: `web:${user.id}`, permissions, entities, now: () => new Date("2026-11-28T16:00:00Z") });
const MON = "2026-11-23";

describe("forestry operations log", () => {
  it("lets the forestry field officer log work, and nobody outside the stream", async () => {
    const ok = await saveOpsEntry(ctx(lesley), { workDate: "2026-11-24", activityKey: "pot_filling", quantity: 2200, workers: 21, mandays: 21 });
    expect(ok.ok).toBe(true);
    expect((await saveOpsEntry(ctx(viewer), { workDate: "2026-11-24", activityKey: "pot_filling", quantity: 1 })).ok).toBe(false);
    expect((await saveOpsEntry(ctx(bambooOfficer), { workDate: "2026-11-24", activityKey: "pot_filling", quantity: 1 })).ok).toBe(false);
    const w = await loadOpsWeek(db, MON);
    expect(w.report.labour.total).toBe(21);
    expect(w.entries).toHaveLength(1);
  });

  it("refuses records scoped anywhere but the forestry stream", async () => {
    const now = new Date().toISOString();
    const r = await handlePush(ctx(manager) as any, { deviceNow: now, mutations: [{ mutationId: crypto.randomUUID(), entity: "forestry.ops_entry", recordId: crypto.randomUUID(), op: "insert", scopeId: "bamboo", deviceTime: now, fields: { workDate: MON, activityKey: "pot_filling" } }] });
    expect(r.results[0]!.status).toBe("rejected");
  });

  it("fills a missing area later, and voids a wrong entry", async () => {
    const e = await saveOpsEntry(ctx(lesley), { workDate: "2026-11-26", activityKey: "bamboo_slashing", workers: 9, mandays: 9 });
    if (!e.ok) throw new Error(e.reason);
    expect((await loadOpsWeek(db, MON)).report.gaps.some((g) => g.kind === "no_quantity")).toBe(true);
    expect((await saveOpsEntry(ctx(lesley), { quantity: 0.2 }, e.id, { quantity: 0 })).ok).toBe(true);
    expect((await loadOpsWeek(db, MON)).report.gaps.some((g) => g.kind === "no_quantity")).toBe(false);
    expect((await voidOpsEntry(ctx(lesley), e.id)).ok).toBe(true);
    expect((await loadOpsWeek(db, MON)).entries).toHaveLength(0);
  });

  it("signs off a week, freezes it, and notices later changes", async () => {
    await saveOpsEntry(ctx(lesley), { workDate: "2026-11-23", activityKey: "pot_filling", quantity: 3820, workers: 22 });
    await saveOpsHse(ctx(lesley), { occurredOn: "2026-11-28", kind: "chemical", item: "Glyphosate", quantity: 5, unit: "L", status: "recorded" });
    expect((await saveNarrative(ctx(lesley), MON, { highlights: "Good week", bogus: "x" })).ok).toBe(true);
    expect((await submitWeek(ctx(lesley), MON)).ok).toBe(true);
    expect(await signOffWeek(ctx(lesley), MON)).toEqual({ ok: false, reason: "forbidden" });
    expect((await signOffWeek(ctx(manager), MON)).ok).toBe(true);

    let w = await loadOpsWeek(db, MON);
    expect(w.week.status).toBe("signed_off");
    expect(w.week.snapshot!.narrative).toEqual({ highlights: "Good week" });
    expect(w.week.snapshot!.hse.chemicals[0]!.quantity).toBe(5);
    expect(w.changedSinceSignOff).toBe(false);
    expect(await saveNarrative(ctx(lesley), MON, { highlights: "edit" })).toEqual({ ok: false, reason: "signed_off" });

    await saveOpsEntry(ctx(lesley), { workDate: "2026-11-24", activityKey: "pot_filling", quantity: 2200, workers: 21 });
    w = await loadOpsWeek(db, MON);
    expect(w.changedSinceSignOff).toBe(true);
    expect(w.week.snapshot!.labour.total).toBe(22);

    expect((await reopenWeek(ctx(manager), MON)).ok).toBe(true);
    expect((await loadOpsWeek(db, MON)).week.status).toBe("draft");
  });

  it("edits the catalogue (leads only) over the defaults", async () => {
    const before = await loadOpsCatalogue(db);
    const pots = before.activities.find((a) => a.key === "pot_filling")!;
    expect(pots.id).toBeUndefined();
    const { id: _id, ...fields } = pots;
    expect((await saveCatalogueRow(ctx(lesley), "activity", { ...fields, weeklyTarget: 15000 })).ok).toBe(false);
    expect((await saveCatalogueRow(ctx(manager), "activity", { ...fields, weeklyTarget: 15000 })).ok).toBe(true);
    const after = await loadOpsCatalogue(db);
    expect(after.activities.find((a) => a.key === "pot_filling")!.weeklyTarget).toBe(15000);
    expect(after.activities).toHaveLength(before.activities.length);
  });
});
