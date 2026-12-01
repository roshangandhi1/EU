"use server";
/** Server actions for the forestry operations pages. Record writes go through the sync engine. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isLocale } from "@eu/core/i18n";
import { isMonday, NARRATIVE_KEYS, OPS_LOCATIONS, OPS_SECTIONS, OPS_UNITS, SPECIES_GROUPS, HSE_KINDS, HSE_STATUSES, HSE_PRIORITIES } from "@eu/forestry";
import {
  loadOpsCatalogue, reopenWeek, saveCatalogueRow, saveNarrative, saveOpsEntry, saveOpsHse, signOffWeek, submitWeek, voidOpsEntry, voidOpsHse,
  type ServerCtx,
} from "@eu/forestry/server";
import { db } from "@/lib/http";
import { entities, permissions } from "@/lib/registry";
import { currentPrincipal } from "@/lib/session";
import { isIsoDate, todayDrc } from "@/lib/dates";
import { parseDecimal } from "@/lib/format";

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const TABS: Record<string, string> = { report: "", daily: "/daily", entries: "/entries", hse: "/hse", comments: "/comments", setup: "/setup" };

async function ctxFor(fd: FormData) {
  const locale = str(fd, "locale");
  if (!isLocale(locale)) redirect("/fr");
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  const week = str(fd, "week");
  const path = `/${locale}/forestry/operations${TABS[str(fd, "tab")] ?? ""}`;
  const back = (q: Record<string, string>, hash = ""): never => {
    revalidatePath(`/${locale}/forestry/operations`, "layout");
    redirect(`${path}?${new URLSearchParams({ ...(isMonday(week) ? { week } : {}), ...q })}${hash}`);
  };
  const ctx: ServerCtx = { db: db(), user: me.user, deviceId: me.deviceId ?? `web:${me.user.id}`, permissions, entities };
  return { week, ctx, back };
}

/** A decimal from the form: null when blank, undefined when not a number. */
const dec = (fd: FormData, k: string): number | null | undefined => {
  const n = parseDecimal(str(fd, k));
  return n === null ? null : Number.isFinite(n) && n >= 0 ? n : undefined;
};
const int = (fd: FormData, k: string): number | null | undefined => {
  const n = dec(fd, k);
  return n == null ? n : Number.isInteger(n) ? n : undefined;
};

// ---------------------------------------------------------------- work entries

export async function saveEntryAction(fd: FormData) {
  const { ctx, back } = await ctxFor(fd);
  const id = str(fd, "id") || undefined;
  const workDate = str(fd, "workDate");
  const activityKey = str(fd, "activityKey");
  const { activities } = await loadOpsCatalogue(ctx.db);
  const a = activities.find((x) => x.key === activityKey);
  const quantity = dec(fd, "quantity");
  const workers = int(fd, "workers");
  const mandays = dec(fd, "mandays");
  if (!a || !isIsoDate(workDate) || workDate > todayDrc() || quantity === undefined || workers === undefined || mandays === undefined) back({ error: "invalid" }, "#entry-form");
  const method = str(fd, "method");
  const fields = {
    workDate, activityKey,
    plotSiteId: a!.location === "plot" ? str(fd, "plotSiteId") || null : null,
    locationText: a!.location === "plot" ? null : str(fd, "locationText").slice(0, 120) || (a!.location === "nursery" ? "Nursery" : null),
    speciesKey: a!.needsSpecies ? str(fd, "speciesKey") || null : null,
    quantity: a!.unit === "none" ? null : quantity,
    workers, mandays,
    method: a!.asksMethod && (method === "mechanical" || method === "chemical") ? method : null,
    note: str(fd, "note").slice(0, 1000) || null,
  };
  let base: Record<string, number> | undefined;
  if (id) {
    try { base = JSON.parse(str(fd, "versions") || "{}"); } catch { base = {}; }
  }
  const r = await saveOpsEntry(ctx, fields, id, id ? Object.fromEntries(Object.keys(fields).map((k) => [k, base?.[k] ?? 0])) : undefined);
  if (!r.ok) back({ error: r.reason === "forbidden" ? "forbidden" : r.reason }, "#entry-form");
  back({ ok: "saved" });
}

export async function deleteEntryAction(fd: FormData) {
  const { ctx, back } = await ctxFor(fd);
  const r = await voidOpsEntry(ctx, str(fd, "id"));
  back(r.ok ? { ok: "deleted" } : { error: r.reason });
}

// ---------------------------------------------------------------- chemicals and HSE

export async function saveHseAction(fd: FormData) {
  const { ctx, back } = await ctxFor(fd);
  const id = str(fd, "id") || undefined;
  const occurredOn = str(fd, "occurredOn");
  const kind = str(fd, "kind");
  const status = str(fd, "status");
  const priority = str(fd, "priority");
  const dueOn = str(fd, "dueOn");
  const quantity = dec(fd, "quantity");
  const mandays = dec(fd, "mandays");
  if (!isIsoDate(occurredOn) || occurredOn > todayDrc() || !(HSE_KINDS as readonly string[]).includes(kind) || !(HSE_STATUSES as readonly string[]).includes(status)
    || !str(fd, "item") || (dueOn && !isIsoDate(dueOn)) || quantity === undefined || mandays === undefined) back({ error: "invalid" }, "#hse-form");
  const fields = {
    occurredOn, kind, status, item: str(fd, "item").slice(0, 160), quantity, unit: str(fd, "unit").slice(0, 20) || null, mandays,
    locationText: str(fd, "locationText").slice(0, 120) || null, details: str(fd, "details").slice(0, 2000) || null,
    nextStep: str(fd, "nextStep").slice(0, 1000) || null, dueOn: dueOn || null,
    priority: (HSE_PRIORITIES as readonly string[]).includes(priority) ? priority : null,
  };
  let base: Record<string, number> = {};
  if (id) { try { base = JSON.parse(str(fd, "versions") || "{}"); } catch { /* use zeros */ } }
  const r = await saveOpsHse(ctx, fields, id, id ? Object.fromEntries(Object.keys(fields).map((k) => [k, base[k] ?? 0])) : undefined);
  if (!r.ok) back({ error: r.reason }, "#hse-form");
  back({ ok: "saved" });
}

export async function deleteHseAction(fd: FormData) {
  const { ctx, back } = await ctxFor(fd);
  const r = await voidOpsHse(ctx, str(fd, "id"));
  back(r.ok ? { ok: "deleted" } : { error: r.reason });
}

// ---------------------------------------------------------------- week workflow

export async function saveNarrativeAction(fd: FormData) {
  const { week, ctx, back } = await ctxFor(fd);
  if (!isMonday(week)) back({ error: "invalid" });
  const r = await saveNarrative(ctx, week, Object.fromEntries(NARRATIVE_KEYS.map((k) => [k, str(fd, k)])));
  back(r.ok ? { ok: "saved" } : { error: r.reason });
}

export async function submitWeekAction(fd: FormData) {
  const { week, ctx, back } = await ctxFor(fd);
  if (!isMonday(week)) back({ error: "invalid" });
  const r = await submitWeek(ctx, week);
  back(r.ok ? { ok: "submitted" } : { error: r.reason });
}

export async function signOffWeekAction(fd: FormData) {
  const { week, ctx, back } = await ctxFor(fd);
  if (!isMonday(week)) back({ error: "invalid" });
  const r = await signOffWeek(ctx, week);
  back(r.ok ? { ok: "signed_off" } : { error: r.reason });
}

export async function reopenWeekAction(fd: FormData) {
  const { week, ctx, back } = await ctxFor(fd);
  if (!isMonday(week)) back({ error: "invalid" });
  const r = await reopenWeek(ctx, week);
  back(r.ok ? { ok: "reopened" } : { error: r.reason });
}

// ---------------------------------------------------------------- setup

export async function saveActivityAction(fd: FormData) {
  const { ctx, back } = await ctxFor(fd);
  const { activities } = await loadOpsCatalogue(ctx.db);
  const key = str(fd, "key") || slug(str(fd, "nameEn"));
  const existing = activities.find((a) => a.key === key);
  if (!str(fd, "key") && existing) back({ error: "invalid" }, "#activities");
  const section = str(fd, "section"), unit = str(fd, "unit"), location = str(fd, "location"), plotStream = str(fd, "plotStream");
  const weeklyTarget = dec(fd, "weeklyTarget"), mdPerHaTarget = dec(fd, "mdPerHaTarget"), sortOrder = int(fd, "sortOrder");
  if (!key || !(OPS_SECTIONS as readonly string[]).includes(section) || !(OPS_UNITS as readonly string[]).includes(unit) || !(OPS_LOCATIONS as readonly string[]).includes(location)
    || weeklyTarget === undefined || mdPerHaTarget === undefined || sortOrder === undefined) back({ error: "invalid" }, "#activities");
  const fields = {
    key, nameEn: str(fd, "nameEn").slice(0, 80), nameFr: str(fd, "nameFr").slice(0, 80) || str(fd, "nameEn").slice(0, 80), section, unit, location,
    plotStream: location === "plot" ? (plotStream === "miombo" ? "miombo" : "bamboo") : null,
    needsSpecies: fd.get("needsSpecies") === "yes", asksMethod: fd.get("asksMethod") === "yes", isWeeding: fd.get("isWeeding") === "yes",
    weeklyTarget, targetBasis: str(fd, "targetBasis").slice(0, 120) || null, mdPerHaTarget,
    sortOrder: sortOrder ?? (existing?.sortOrder ?? (Math.max(0, ...activities.map((a) => a.sortOrder)) + 10)), active: fd.get("active") !== "no",
  };
  if (!fields.nameEn) back({ error: "invalid" }, "#activities");
  const r = await saveCatalogueRow(ctx, "activity", fields, existing?.id);
  back(r.ok ? { ok: "saved" } : { error: r.reason }, "#activities");
}

export async function saveSpeciesAction(fd: FormData) {
  const { ctx, back } = await ctxFor(fd);
  const { species } = await loadOpsCatalogue(ctx.db);
  const key = str(fd, "key") || slug(str(fd, "name"));
  const existing = species.find((x) => x.key === key);
  if (!str(fd, "key") && existing) back({ error: "invalid" }, "#species");
  const group = str(fd, "speciesGroup");
  const baseline = int(fd, "baseline");
  const asOf = str(fd, "baselineAsOf");
  if (!key || !str(fd, "name") || !(SPECIES_GROUPS as readonly string[]).includes(group) || baseline === undefined || (asOf && !isIsoDate(asOf))) back({ error: "invalid" }, "#species");
  const r = await saveCatalogueRow(ctx, "species", {
    key, name: str(fd, "name").slice(0, 80), speciesGroup: group, baseline: baseline ?? 0, baselineAsOf: asOf || null,
    sortOrder: existing?.sortOrder ?? (Math.max(0, ...species.map((x) => x.sortOrder)) + 10), active: fd.get("active") !== "no",
  }, existing?.id);
  back(r.ok ? { ok: "saved" } : { error: r.reason }, "#species");
}

function slug(s: string): string {
  const k = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return /^[a-z]/.test(k) ? k : k ? `a_${k}` : "";
}
