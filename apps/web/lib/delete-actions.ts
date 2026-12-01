"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isLocale } from "@eu/core/i18n";
import { db } from "./http";
import { entities, permissions } from "./registry";
import { currentPrincipal } from "./session";
import { canDeleteSites, deleteSite, linkedRecords, restoreSite, type DeletableKind } from "./site-delete";
import { canPurge, purgePreview, purgeSite, removedDemoSites } from "./site-purge";
import { demoSiteIds } from "./demo";
import { blobConfigured, vercelBlobs } from "./blob";

const KINDS: DeletableKind[] = ["borehole", "plot", "school"];

export type DeletePreview =
  | { ok: true; name: string; linked: { label: { en: string; fr: string }; n: number; own: boolean }[] }
  | { ok: false; reason: string };

/** What the confirmation dialog shows: the site's name and the live records held under it. */
export async function previewDelete(siteId: string, kind: string): Promise<DeletePreview> {
  const me = await currentPrincipal();
  if (!me || !canDeleteSites(permissions, me.user)) return { ok: false, reason: "forbidden" };
  const r = await linkedRecords(db(), entities, siteId);
  if (!r || r.site.kind !== kind || !r.site.active) return { ok: false, reason: "not_found" };
  const own = new Set(["boreholes.borehole", "bamboo.plot", "miombo.plot", "school.school"]);
  return { ok: true, name: r.site.name, linked: r.linked.map((l) => ({ label: l.label, n: l.n, own: own.has(l.entity) })) };
}

export type DeleteState = { ok: false; reason: string } | null;

/** Deletes the site (system administrators only), then reloads the list it was deleted from with a notice. */
export async function deleteSiteAction(_prev: DeleteState, fd: FormData): Promise<DeleteState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const locale = s("locale");
  const kind = s("kind") as DeletableKind;
  const me = await currentPrincipal();
  if (!me || !isLocale(locale) || !KINDS.includes(kind)) return { ok: false, reason: "forbidden" };
  const reason = s("reason").slice(0, 500) || "Archived by a system administrator";
  const r = await deleteSite({ db: db(), user: me.user, deviceId: me.deviceId ?? `web:${me.user.id}`, permissions, entities }, s("siteId"), kind, reason);
  if (!r.ok) return { ok: false, reason: r.reason };
  const back = s("back").startsWith(`/${locale}/`) ? s("back").split(/[?#]/)[0]! : `/${locale}`;
  revalidatePath(back);
  // The site's own record is one of the voided records; the notice counts the others.
  redirect(`${back}?${new URLSearchParams({ deleted: r.name, n: String(Math.max(0, r.voided - 1)) })}`);
}

/** Restores an archived site and its records (system administrators only), then reloads the list. */
export async function restoreSiteAction(_prev: DeleteState, fd: FormData): Promise<DeleteState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const locale = s("locale");
  const kind = s("kind") as DeletableKind;
  const me = await currentPrincipal();
  if (!me || !isLocale(locale) || !KINDS.includes(kind)) return { ok: false, reason: "forbidden" };
  const r = await restoreSite({ db: db(), user: me.user, deviceId: me.deviceId ?? `web:${me.user.id}`, permissions, entities }, s("siteId"), kind);
  if (!r.ok) return { ok: false, reason: r.reason };
  const back = s("back").startsWith(`/${locale}/`) ? s("back").split(/[?#]/)[0]! : `/${locale}`;
  revalidatePath(back);
  redirect(`${back}?${new URLSearchParams({ restored: r.name, n: String(r.voided) })}`);
}

export type PurgePreview = { ok: true; name: string; records: number; photos: number } | { ok: false; reason: string };

/** What the permanent-delete dialog shows: how many records and photos will be erased. */
export async function previewPurge(siteId: string): Promise<PurgePreview> {
  const me = await currentPrincipal();
  if (!me) return { ok: false, reason: "forbidden" };
  const ctx = { db: db(), user: me.user, permissions, entities };
  if (siteId !== ALL_DEMO) return purgePreview(ctx, siteId);
  // Every removed demo site this person may erase, added up.
  const out = { ok: true as const, name: "DEMO", records: 0, photos: 0 };
  for (const site of await purgeableDemo(me.user)) {
    const p = await purgePreview(ctx, site.id);
    if (p.ok) { out.records += p.records; out.photos += p.photos; }
  }
  return out;
}

/** The "site id" the demo page uses to erase all removed demo data at once; the word to type is DEMO. */
const ALL_DEMO = "__all_removed_demo__";

async function purgeableDemo(user: Parameters<typeof canPurge>[1]) {
  return (await removedDemoSites(db(), entities, await demoSiteIds(db()))).filter((s) => canPurge(permissions, user, s.stream));
}

/**
 * Permanently deletes an archived site (or removed demo site) after the person typed its name,
 * then reloads the page it was deleted from with a notice.
 */
export async function purgeSiteAction(_prev: DeleteState, fd: FormData): Promise<DeleteState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const locale = s("locale");
  const me = await currentPrincipal();
  if (!me || !isLocale(locale)) return { ok: false, reason: "forbidden" };
  const ctx = { db: db(), user: me.user, permissions, entities, blobs: blobConfigured() ? vercelBlobs : null };
  let r: Awaited<ReturnType<typeof purgeSite>>;
  if (s("siteId") === ALL_DEMO) {
    if (s("confirm") !== "DEMO") return { ok: false, reason: "name_mismatch" };
    const list = await purgeableDemo(me.user);
    if (list.length === 0) return { ok: false, reason: "not_archived" };
    let records = 0;
    for (const site of list) {
      const one = await purgeSite(ctx, site.id, site.name);
      if (!one.ok) return { ok: false, reason: one.reason };
      records += one.records;
    }
    r = { ok: true, name: "__demo__", records, photos: 0 };
  } else r = await purgeSite(ctx, s("siteId"), s("confirm"));
  if (!r.ok) return { ok: false, reason: r.reason };
  const back = s("back").startsWith(`/${locale}/`) ? s("back").split(/[?#]/)[0]! : `/${locale}`;
  revalidatePath(back);
  redirect(`${back}?${new URLSearchParams({ purged: r.name, n: String(r.records) })}`);
}
