import { auditLog, changeLog, files, roleAssignments, siteArchives, sites, users, type Db } from "@eu/db";
import { createTestDb } from "@eu/db/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { schoolsTables } from "@eu/schools";
import { demoSiteIds, loadDemo, removeDemo } from "../lib/demo";
import { deleteSite } from "../lib/site-delete";
import { canPurge, purgePreview, purgeSite, removedDemoSites } from "../lib/site-purge";
import { entities, permissions } from "../lib/registry";
import { normaliseShowPassword } from "../lib/show-password";

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: Db;
let close: () => Promise<void>;
let admin: Parameters<typeof loadDemo>[0];
type Role = "system_admin" | "programme_manager" | "stream_lead" | "field_officer" | "viewer" | "headteacher" | "school_admin";
const as = (role: Role, scope: any = { type: "global" }) => ({ ...admin, user: { id: admin.user.id, assignments: [{ role, scope }] } });

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  const [u] = await (db as any).insert(users).values({ email: "admin@example.org", name: "Admin", passwordHash: "x" }).returning();
  admin = { db, user: { id: u.id, assignments: [{ role: "system_admin", scope: { type: "global" } }] }, deviceId: "web:test", permissions, entities };
  const r = await loadDemo(admin);
  if (!r.ok) throw new Error(r.reason);
}, 120_000);
afterEach(async () => close());

const activeSite = async (kind: string, stream?: string) =>
  ((await (db as any).select().from(sites).where(eq(sites.kind, kind))) as any[]).find((s) => s.active && (!stream || s.stream === stream))!;

describe("who may permanently delete (default roles)", () => {
  it("system administrators, programme managers and the stream's own lead; nobody else", () => {
    const u = (role: Role, scope: any = { type: "global" }) => ({ id: "x", assignments: [{ role, scope }] });
    for (const s of ["schools", "boreholes", "bamboo", "miombo"]) {
      expect(canPurge(permissions, u("system_admin"), s)).toBe(true);
      expect(canPurge(permissions, u("programme_manager"), s)).toBe(true);
      expect(canPurge(permissions, u("viewer"), s)).toBe(false);
      expect(canPurge(permissions, u("field_officer"), s)).toBe(false);
    }
    expect(canPurge(permissions, u("stream_lead", { type: "stream", stream: "boreholes" }), "boreholes")).toBe(true);
    expect(canPurge(permissions, u("stream_lead", { type: "stream", stream: "boreholes" }), "bamboo")).toBe(false);
    expect(canPurge(permissions, u("headteacher", { type: "site", siteId: "s1", stream: "schools" }), "schools")).toBe(false);
    expect(canPurge(permissions, u("system_admin"), "platform")).toBe(false);
  });

  it("follows the roles saved in Settings", () => {
    const u = (role: Role) => ({ id: "x", assignments: [{ role, scope: { type: "global" } as const }] });
    try {
      permissions.setOverrides({ "boreholes.archive.purge": ["system_admin"] });
      expect(canPurge(permissions, u("programme_manager"), "boreholes")).toBe(false);
      expect(canPurge(permissions, u("programme_manager"), "schools")).toBe(true);
      expect(canPurge(permissions, u("system_admin"), "boreholes")).toBe(true);
    } finally {
      permissions.setOverrides({});
    }
  });
});

describe("permanent delete of an archived site", () => {
  it("refuses a live site, a wrong name and a role without the right; then erases the school and everything under it", async () => {
    const school = await activeSite("school");
    expect(await purgeSite(admin, school.id, school.name)).toEqual({ ok: false, reason: "not_archived" });
    expect((await deleteSite(admin, school.id, "school", "Test")).ok).toBe(true);
    expect(await purgeSite(as("field_officer"), school.id, school.name)).toEqual({ ok: false, reason: "forbidden" });
    expect(await purgeSite(as("stream_lead", { type: "stream", stream: "boreholes" }), school.id, school.name)).toEqual({ ok: false, reason: "forbidden" });
    expect(await purgeSite(admin, school.id, "not the name")).toEqual({ ok: false, reason: "name_mismatch" });

    const preview = await purgePreview(admin, school.id);
    expect(preview.ok && preview.records).toBeGreaterThan(10);

    // A site-scoped role at that school, to check it goes too.
    await (db as any).insert(roleAssignments).values({ userId: admin.user.id, role: "headteacher", scopeType: "site", scopeValue: school.id });
    const studentIds = ((await (db as any).select({ id: schoolsTables.schoolStudents.id }).from(schoolsTables.schoolStudents).where(eq(schoolsTables.schoolStudents.scopeId, school.id))) as any[]).map((r) => r.id);
    expect(studentIds.length).toBeGreaterThan(0);

    // A programme manager may erase (default roles), though only system administrators archive and restore.
    const r = await purgeSite(as("programme_manager"), school.id, ` ${school.name} `);
    expect(r).toMatchObject({ ok: true, name: school.name });
    expect(r.ok && r.records).toBe(preview.ok && preview.records);

    const d = db as any;
    expect(await d.select().from(sites).where(eq(sites.id, school.id))).toEqual([]);
    expect(await d.select().from(siteArchives).where(eq(siteArchives.siteId, school.id))).toEqual([]);
    expect(await d.select().from(schoolsTables.schoolSchools).where(eq(schoolsTables.schoolSchools.siteId, school.id))).toEqual([]);
    expect(await d.select().from(schoolsTables.schoolStudents).where(eq(schoolsTables.schoolStudents.scopeId, school.id))).toEqual([]);
    expect(await d.select().from(schoolsTables.schoolPayments).where(eq(schoolsTables.schoolPayments.scopeId, school.id))).toEqual([]);
    expect(await d.select().from(changeLog).where(eq(changeLog.scopeId, school.id))).toEqual([]);
    expect(await d.select().from(auditLog).where(and(eq(auditLog.entity, "school.student"), inArray(auditLog.recordId, studentIds)))).toEqual([]);
    expect(await d.select().from(roleAssignments).where(eq(roleAssignments.scopeValue, school.id))).toEqual([]);
    // The deletion itself stays on record.
    const [log] = await d.select().from(auditLog).where(and(eq(auditLog.entity, "site"), eq(auditLog.recordId, school.id)));
    expect(log).toMatchObject({ op: "purge", userId: admin.user.id });
    expect(log.oldValues).toMatchObject({ name: school.name, kind: "school" });
  }, 60_000);

  it("erases a plot's photo rows and asks storage to erase their files, sparing shared and placeholder paths", async () => {
    const plot = await activeSite("plot", "bamboo");
    const d = db as any;
    await d.insert(files).values({ id: crypto.randomUUID(), entity: "bamboo.planting", scopeId: plot.id, mime: "image/jpeg", bytes: 1, sha256: "a".repeat(64), blobPath: "photos/mine.jpg", takenAt: new Date(), createdBy: admin.user.id });
    expect((await deleteSite(admin, plot.id, "plot", "Test")).ok).toBe(true);
    const erased: string[] = [];
    const blobs = { put: async () => undefined, get: async () => null, del: async (p: string[]) => { erased.push(...p); } };
    const r = await purgeSite({ ...admin, blobs }, plot.id, plot.name);
    expect(r.ok && r.photos).toBeGreaterThanOrEqual(1);
    expect(erased).toEqual(["photos/mine.jpg"]);
    expect(await d.select().from(files).where(eq(files.scopeId, plot.id))).toEqual([]);
  }, 60_000);
});

describe("removed demo data", () => {
  it("lists removed demo places and erases them", async () => {
    expect(await removedDemoSites(db, entities, await demoSiteIds(db))).toEqual([]);
    expect((await removeDemo(admin)).ok).toBe(true);
    const removed = await removedDemoSites(db, entities, await demoSiteIds(db));
    expect(removed.length).toBeGreaterThan(3);
    for (const s of removed) expect((await purgeSite(admin, s.id, s.name)).ok).toBe(true);
    expect(await removedDemoSites(db, entities, await demoSiteIds(db))).toEqual([]);
    // And the demo can be loaded again afterwards.
    expect((await loadDemo(admin)).ok).toBe(true);
  }, 120_000);
});

describe("show password setting", () => {
  it("is on unless explicitly turned off, per app", () => {
    expect(normaliseShowPassword(undefined)).toEqual({ web: true, mobile: true });
    expect(normaliseShowPassword({ web: false })).toEqual({ web: false, mobile: true });
    expect(normaliseShowPassword({ web: "no", mobile: false })).toEqual({ web: true, mobile: false });
  });
});
