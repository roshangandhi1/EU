/**
 * Permanent deletion of an archived borehole, plot or school, or of removed demo data.
 *
 * Archiving (lib/site-delete.ts) keeps everything and can be undone. This cannot: it erases the
 * site, every record ever held under it (live or voided), their history in the audit log, the
 * sync bookkeeping that points at them, their photos (rows and stored files), archive rows and
 * role assignments at that site. One audit row ("purge") records who erased what and when, with
 * the counts, so the deletion itself stays on record.
 *
 * Only an inactive site with no live record can be erased, i.e. one that was archived or whose
 * demo data was removed. Who may do it is the per-stream action `<stream>.archive.purge`.
 */
import { auditLog, changeLog, evidenceDecisions, files, roleAssignments, siteArchives, sites, syncConflicts, syncMutations, type Db } from "@eu/db";
import type { PermissionRegistry, Stream, UserContext } from "@eu/core";
import type { EntityRegistry } from "@eu/sync";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { photoPoints } from "@eu/forestry/db/schema";
import { schoolsTables } from "@eu/schools";
import type { BlobStore } from "./files";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyDb = any;

export const PURGE_STREAMS = ["schools", "boreholes", "bamboo", "miombo"] as const;
export type PurgeStream = (typeof PURGE_STREAMS)[number];

/** Site tables that hold records under a site but are not synced entities. */
const EXTRA_TABLES: AnyDb[] = [photoPoints];

export const purgeAction = (stream: string) => `${stream}.archive.purge`;

/** May the user permanently delete archived material of this stream? */
export function canPurge(permissions: PermissionRegistry, user: UserContext, stream: string, siteId?: string): boolean {
  return (PURGE_STREAMS as readonly string[]).includes(stream) && permissions.can(user, purgeAction(stream), { stream: stream as Stream, siteId: siteId ?? null });
}

/** Can the user purge in at least one stream (decides whether the Archived lists are shown)? */
export const canPurgeAny = (permissions: PermissionRegistry, user: UserContext) => PURGE_STREAMS.some((s) => canPurge(permissions, user, s));

export interface PurgeCtx {
  db: Db;
  user: UserContext;
  permissions: PermissionRegistry;
  entities: EntityRegistry;
  /** Where photo bytes live; when it can delete, unreferenced photos are erased too. */
  blobs?: (BlobStore & { del?(paths: string[]): Promise<void> }) | null;
}

export type PurgeResult = { ok: true; name: string; records: number; photos: number } | { ok: false; reason: string };

/** Every table that can hold records under a site of this stream (entities share tables, e.g. bamboo/miombo plots). */
function siteTables(entities: EntityRegistry, stream: string): AnyDb[] {
  const out = new Set<AnyDb>();
  for (const e of entities.all()) if (e.stream === stream) out.add(e.table);
  for (const t of EXTRA_TABLES) out.add(t);
  return [...out];
}

/** Live (not voided) records still held under the site. */
async function liveCount(d: AnyDb, entities: EntityRegistry, site: { id: string; stream: string }): Promise<number> {
  let n = 0;
  for (const e of entities.all()) {
    if (e.stream !== site.stream) continue;
    const t = e.table as AnyDb;
    const [r] = await d.select({ n: count() }).from(t).where(and(eq(t.scopeId, site.id), isNull(t.voidedAt)));
    n += Number(r?.n ?? 0);
  }
  return n;
}

/** What a purge of this site would erase (for the confirmation dialog). */
export async function purgePreview(ctx: PurgeCtx, siteId: string): Promise<{ ok: true; name: string; records: number; photos: number } | { ok: false; reason: string }> {
  const d = ctx.db as AnyDb;
  const [site] = await d.select().from(sites).where(eq(sites.id, siteId));
  if (!site) return { ok: false, reason: "not_found" };
  if (!canPurge(ctx.permissions, ctx.user, site.stream, site.id)) return { ok: false, reason: "forbidden" };
  if (site.active || (await liveCount(d, ctx.entities, site)) > 0) return { ok: false, reason: "not_archived" };
  let records = 0;
  for (const t of siteTables(ctx.entities, site.stream)) {
    const [r] = await d.select({ n: count() }).from(t).where(eq(t.scopeId, siteId));
    records += Number(r?.n ?? 0);
  }
  const [p] = await d.select({ n: count() }).from(files).where(eq(files.scopeId, siteId));
  return { ok: true, name: site.name, records, photos: Number(p?.n ?? 0) };
}

/**
 * Erases the site and everything under it. `confirmName` must equal the site's name (the
 * confirmation step), so a stale or mistaken form cannot erase another site.
 */
export async function purgeSite(ctx: PurgeCtx, siteId: string, confirmName: string): Promise<PurgeResult> {
  const d = ctx.db as AnyDb;
  const [site] = await d.select().from(sites).where(eq(sites.id, siteId));
  if (!site) return { ok: false, reason: "not_found" };
  if (!canPurge(ctx.permissions, ctx.user, site.stream, site.id)) return { ok: false, reason: "forbidden" };
  if (confirmName.trim() !== site.name.trim()) return { ok: false, reason: "name_mismatch" };
  if (site.active || (await liveCount(d, ctx.entities, site)) > 0) return { ok: false, reason: "not_archived" };
  const [child] = await d.select({ id: sites.id }).from(sites).where(and(eq(sites.parentId, siteId), eq(sites.active, true)));
  if (child) return { ok: false, reason: "has_children" };

  let records = 0;
  let photoCount = 0;
  let blobPaths: string[] = [];
  await d.transaction(async (tx: AnyDb) => {
    // Which records go: their ids also clear audit, sync and evidence rows.
    const byEntity: { names: string[]; ids: string[] }[] = [];
    for (const t of siteTables(ctx.entities, site.stream)) {
      const rows = (await tx.select({ id: t.id }).from(t).where(eq(t.scopeId, siteId))) as { id: string }[];
      const names = ctx.entities.all().filter((e) => e.table === t).map((e) => e.name);
      if (rows.length) byEntity.push({ names: names.length ? names : ["_extra"], ids: rows.map((r) => String(r.id)) });
      records += rows.length;
      await tx.delete(t).where(eq(t.scopeId, siteId));
    }
    for (const { names, ids } of byEntity) {
      for (let i = 0; i < ids.length; i += 500) {
        const chunk = ids.slice(i, i + 500);
        await tx.delete(auditLog).where(and(inArray(auditLog.entity, names), inArray(auditLog.recordId, chunk)));
        await tx.delete(changeLog).where(and(inArray(changeLog.entity, names), inArray(changeLog.recordId, chunk)));
        await tx.delete(syncMutations).where(and(inArray(syncMutations.entity, names), inArray(syncMutations.recordId, chunk)));
        await tx.delete(evidenceDecisions).where(and(inArray(evidenceDecisions.entity, names), inArray(evidenceDecisions.recordId, chunk)));
      }
    }
    // Anything else scoped to the site (audit rows of rejected writes, conflicts, change feed).
    await tx.delete(auditLog).where(eq(auditLog.scopeId, siteId));
    await tx.delete(changeLog).where(eq(changeLog.scopeId, siteId));
    await tx.delete(syncConflicts).where(eq(syncConflicts.scopeId, siteId));
    // Photos: rows now, stored bytes after commit (only paths no other photo row uses).
    const photos = (await tx.select({ id: files.id, blobPath: files.blobPath }).from(files).where(eq(files.scopeId, siteId))) as { id: string; blobPath: string }[];
    if (photos.length) {
      await tx.delete(files).where(eq(files.scopeId, siteId));
      const paths = [...new Set(photos.map((p) => p.blobPath))];
      const stillUsed = new Set(((await tx.select({ p: files.blobPath }).from(files).where(inArray(files.blobPath, paths))) as { p: string }[]).map((r) => r.p));
      // "demo/…" placeholder paths were never stored, so there is nothing to erase for them.
      blobPaths = paths.filter((p) => !stillUsed.has(p) && !p.startsWith("demo/"));
    }
    // The school's own row is keyed by site_id too (its scope_id is the same site).
    if (site.kind === "school") await tx.delete(schoolsTables.schoolSchools).where(eq(schoolsTables.schoolSchools.siteId, siteId));
    await tx.delete(roleAssignments).where(and(eq(roleAssignments.scopeType, "site"), eq(roleAssignments.scopeValue, siteId)));
    await tx.delete(siteArchives).where(eq(siteArchives.siteId, siteId));
    await tx.delete(sites).where(eq(sites.id, siteId));
    await tx.insert(auditLog).values({
      entity: "site", recordId: siteId, scopeId: null, op: "purge", userId: ctx.user.id, deviceId: null, deviceTime: new Date(), clockSuspect: false,
      mutationId: null, oldValues: { name: site.name, kind: site.kind, stream: site.stream }, newValues: { records, photos: photos.length },
      note: `Permanently deleted ${site.kind} "${site.name}" with ${records} records and ${photos.length} photos`,
    });
    photoCount = photos.length;
  });
  if (blobPaths.length && ctx.blobs?.del) {
    // Best effort: a failure leaves an orphaned file in storage, never a broken record.
    try { await ctx.blobs.del(blobPaths); } catch { /* ignore */ }
  }
  return { ok: true, name: site.name, records, photos: photoCount };
}

/** Inactive demo sites whose records were all voided by "Remove demo data", and so can be erased. */
export async function removedDemoSites(db: Db, entities: EntityRegistry, demoSiteIds: string[]): Promise<{ id: string; name: string; stream: string }[]> {
  if (demoSiteIds.length === 0) return [];
  const d = db as AnyDb;
  const rows = (await d.select({ id: sites.id, name: sites.name, stream: sites.stream }).from(sites)
    .where(and(inArray(sites.id, demoSiteIds), eq(sites.active, false)))) as { id: string; name: string; stream: string }[];
  const out = [];
  for (const r of rows) if ((await liveCount(d, entities, r)) === 0) out.push(r);
  return out;
}
