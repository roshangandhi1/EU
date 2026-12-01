"use server";
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isLocale } from "@eu/core/i18n";
import { fa, plantingRules, plotSchema, type ForestryStream } from "@eu/forestry";
import { plotBoundaries, plots } from "@eu/forestry/db/schema";
import { handlePush } from "@eu/sync/server";
import { addPlanting, deletePlanting, editPlanting, loadSettings, type PlantingInput } from "@eu/forestry/server";
import { db } from "@/lib/http";
import { entities, permissions } from "@/lib/registry";
import { currentPrincipal } from "@/lib/session";
import { isIsoDate, todayDrc } from "@/lib/dates";

/* eslint-disable @typescript-eslint/no-explicit-any */
const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const STATUSES = plotSchema.shape.status.options;

async function ctxFor(fd: FormData) {
  const locale = str(fd, "locale");
  if (!isLocale(locale)) redirect("/fr");
  const stream = str(fd, "stream");
  if (stream !== "bamboo" && stream !== "miombo") redirect(`/${locale}`);
  const siteId = str(fd, "siteId");
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  const path = `/${locale}/forestry/${stream}/${encodeURIComponent(siteId)}`;
  const back = (q: Record<string, string>, hash = ""): never => redirect(`${path}?${new URLSearchParams(q)}${hash}`);
  const ctx = { db: db(), user: me.user, deviceId: me.deviceId ?? `web:${me.user.id}`, permissions, entities };
  return { stream: stream as ForestryStream, siteId, me, path, back, ctx };
}

/**
 * Approve the plot's latest boundary as its reference from a date (stream leads and managers).
 * Append-only: the approval history is never lost, and a later approval supersedes it.
 */
export async function approveBoundaryAction(fd: FormData) {
  const { stream, siteId, me, path, back, ctx } = await ctxFor(fd);
  if (!permissions.can(me.user, fa(stream, "boundary.approve"), { stream, siteId })) back({ error: "forbidden" }, "#boundary");
  const from = str(fd, "effectiveFrom");
  const boundaryId = str(fd, "boundaryId");
  if (!isIsoDate(from) || from > todayDrc()) back({ error: "invalid" }, "#boundary");
  const [b] = await (db() as any).select({ id: plotBoundaries.id }).from(plotBoundaries)
    .where(and(eq(plotBoundaries.id, boundaryId), eq(plotBoundaries.scopeId, siteId), isNull(plotBoundaries.voidedAt)));
  if (!b) back({ error: "not_found" }, "#boundary");
  const now = new Date().toISOString();
  const res = await handlePush(ctx, {
    deviceNow: now,
    mutations: [{
      mutationId: randomUUID(), entity: `${stream}.boundary_approval`, recordId: randomUUID(), op: "insert", scopeId: siteId, deviceTime: now,
      fields: { boundaryId, effectiveFrom: from, checkedAgainst: str(fd, "checkedAgainst").slice(0, 200) || null, note: str(fd, "note").slice(0, 4000) || null },
    }],
  });
  const r = res.results[0]!;
  revalidatePath(path);
  if (r.status === "applied" || r.status === "duplicate") back({ ok: "approved" }, "#boundary");
  back({ error: r.reason ?? r.status }, "#boundary");
}

/** Edit a plot's basic attributes (stream leads and managers): village, local name, status, public visibility. */
export async function updatePlotAction(fd: FormData) {
  const { stream, siteId, me, path, back, ctx } = await ctxFor(fd);
  if (!permissions.can(me.user, fa(stream, "plot.write"), { stream, siteId })) back({ error: "forbidden" }, "#edit");
  const village = str(fd, "village");
  const status = str(fd, "status");
  const localName = str(fd, "localName");
  if (!village || village.length > 120 || localName.length > 120 || !STATUSES.includes(status as never)) back({ error: "invalid" }, "#edit");
  const [row] = await (db() as any).select().from(plots).where(and(eq(plots.scopeId, siteId), eq(plots.stream, stream)));
  if (!row) back({ error: "not_found" });
  const fields: Record<string, unknown> = {
    village, status, localName: localName || null, publicVisible: fd.get("publicVisible") === "yes",
    species: fd.getAll("species").map(String).filter(Boolean),
  };
  let seen: Record<string, number> = {};
  try { seen = JSON.parse(str(fd, "seen") || "{}"); } catch { /* fall back to the current versions */ }
  const base = Object.fromEntries(Object.keys(fields).map((k) => [k, seen[k] ?? row.fieldVersions?.[k] ?? 0]));
  const now = new Date().toISOString();
  const res = await handlePush(ctx, {
    deviceNow: now,
    mutations: [{ mutationId: randomUUID(), entity: `${stream}.plot`, recordId: row.id, op: "update", scopeId: siteId, deviceTime: now, fields, baseFieldVersions: base }],
  });
  const r = res.results[0]!;
  revalidatePath(path);
  if (r.status === "applied") back({ ok: "saved" });
  if (r.status === "partial") back({ ok: "conflict" });
  back({ error: r.reason ?? r.status }, "#edit");
}

/** Planting on the web is for system administrators (Roshan, 27 Nov 2026); phones keep their own rules. */
const canPlantOnWeb = (me: { user: Parameters<typeof permissions.can>[0] }) => permissions.can(me.user, "platform.admin", { stream: "platform" });

/**
 * Reads a planting form: one figure per species (blank = none), same rules as the phone's form
 * (a date not in the future, at least one species, whole numbers of 1 or more). Bamboo gives
 * plants per hectare and has no replacement planting; miombo gives plants counted.
 */
async function plantingInput(fd: FormData, stream: ForestryStream): Promise<PlantingInput | null> {
  const on = str(fd, "plantedOn");
  if (!isIsoDate(on) || on > todayDrc()) return null;
  const rules = plantingRules[stream];
  const prefix = rules.entry === "per_ha" ? "perha:" : "count:";
  const max = rules.entry === "per_ha" ? 100_000 : 10_000_000;
  const known = new Set((await loadSettings(db(), stream)).speciesList.map((x) => x.key));
  const lines: PlantingInput["lines"] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith(prefix) || typeof v !== "string" || !v.trim()) continue;
    const species = k.slice(prefix.length);
    const n = Number(v.replace(/[\s\u202f]/g, ""));
    if (!known.has(species) || !Number.isInteger(n) || n < 1 || n > max) return null;
    lines.push(rules.entry === "per_ha" ? { species, perHa: n } : { species, count: n });
  }
  if (lines.length === 0) return null;
  const team = str(fd, "team");
  const notes = str(fd, "notes");
  if (team.length > 200 || notes.length > 4000) return null;
  // Bamboo: hectares covered; blank or the whole plot is stored as "whole plot" (null).
  let areaPlantedHa: number | null = null;
  if (rules.entry === "per_ha" && str(fd, "areaPlantedHa")) {
    const a = Number(str(fd, "areaPlantedHa").replace(/[\s\u202f]/g, "").replace(",", "."));
    if (!Number.isFinite(a) || a <= 0 || a > 100_000) return null;
    const plotHa = Number(str(fd, "plotAreaHa")) || 0;
    areaPlantedHa = plotHa > 0 && Math.abs(a - plotHa) < 0.005 ? null : Math.round(a * 100) / 100;
  }
  // People on the job and person-days, for the weekly forestry report (blank = not recorded / full days).
  const n = (k: string) => { const v = str(fd, k).replace(/[\s\u202f]/g, "").replace(",", "."); return v ? Number(v) : null; };
  const workers = n("workers");
  const mandays = n("mandays");
  if (workers != null && (!Number.isInteger(workers) || workers < 0 || workers > 10_000)) return null;
  if (mandays != null && (!Number.isFinite(mandays) || mandays < 0 || mandays > 10_000)) return null;
  return {
    plantedOn: on, lines, isGapFilling: rules.replacement && str(fd, "kind") === "gap", areaPlantedHa, team: team || null, notes: notes || null,
    workers, mandays: mandays != null ? Math.round(mandays * 10) / 10 : null,
  };
}

export async function addPlantingAction(fd: FormData) {
  const { stream, siteId, me, path, back, ctx } = await ctxFor(fd);
  if (!canPlantOnWeb(me)) back({ error: "forbidden" }, "#planting");
  const input = await plantingInput(fd, stream);
  if (!input) back({ error: "planting_invalid" }, "#planting");
  const r = await addPlanting(ctx, stream, siteId, input!);
  revalidatePath(path);
  if (r.ok) back({ ok: "planting_saved" }, "#planting");
  back({ error: r.ok ? "" : r.reason }, "#planting");
}

export async function editPlantingAction(fd: FormData) {
  const { stream, siteId, me, path, back, ctx } = await ctxFor(fd);
  if (!canPlantOnWeb(me)) back({ error: "forbidden" }, "#planting");
  const input = await plantingInput(fd, stream);
  if (!input) back({ error: "planting_invalid" }, "#planting");
  const r = await editPlanting(ctx, stream, siteId, str(fd, "plantingId"), input!);
  revalidatePath(path);
  if (r.ok) back({ ok: "planting_updated" }, "#planting");
  back({ error: r.ok ? "" : r.reason }, "#planting");
}

export async function deletePlantingAction(fd: FormData) {
  const { stream, siteId, me, path, back, ctx } = await ctxFor(fd);
  if (!canPlantOnWeb(me)) back({ error: "forbidden" }, "#planting");
  const r = await deletePlanting(ctx, stream, siteId, str(fd, "plantingId"));
  revalidatePath(path);
  if (r.ok) back({ ok: "planting_deleted" }, "#planting");
  back({ error: r.ok ? "" : r.reason }, "#planting");
}
