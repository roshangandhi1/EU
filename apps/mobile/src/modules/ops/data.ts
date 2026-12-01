import { addDays, areaHa, buildWeekReport, defaultOpsActivities, defaultOpsSpecies, mergeByKey, plantingAsEntry, type OpsActivity, type OpsEntry, type OpsHse, type OpsSpecies, type PlantingLine } from "@eu/forestry/mobile";
import type { SyncClient } from "@eu/sync/client";

/** Forestry operations records are stream-wide: they all sit under the "forestry" scope. */
export const OPS_SCOPE = "forestry";

const live = (r: Record<string, unknown>) => !r.voidedAt;
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

export interface OpsPlot { siteId: string; code: string; stream: "bamboo" | "miombo" }
export type PhoneEntry = OpsEntry & { id: string };
export type PhoneHse = OpsHse & { id: string };

/** The activity list and species list: changes made on the web over the built-in defaults. */
export async function loadCatalogue(client: SyncClient): Promise<{ activities: OpsActivity[]; species: OpsSpecies[] }> {
  const [acts, spp] = await Promise.all([client.list("forestry.ops_activity"), client.list("forestry.ops_species")]);
  const activities = mergeByKey<OpsActivity>(defaultOpsActivities, acts.filter(live).map((r) => ({
    ...(r as unknown as OpsActivity), weeklyTarget: num(r.weeklyTarget), mdPerHaTarget: num(r.mdPerHaTarget),
  }))).filter((a) => a.active).sort((a, b) => a.sortOrder - b.sortOrder);
  const species = mergeByKey<OpsSpecies>(defaultOpsSpecies, spp.filter(live).map((r) => r as unknown as OpsSpecies))
    .filter((s) => s.active).sort((a, b) => a.sortOrder - b.sortOrder);
  return { activities, species };
}

/** Bamboo and miombo plots this phone holds, for "where was the work done". */
export async function loadPlots(client: SyncClient): Promise<OpsPlot[]> {
  const out: OpsPlot[] = [];
  for (const stream of ["bamboo", "miombo"] as const) {
    for (const p of (await client.list(`${stream}.plot`)).filter(live)) out.push({ siteId: String(p.scopeId), code: String(p.code ?? ""), stream });
  }
  return out.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

/** Work-log entries, plus plantings on the plots this phone holds (recorded once, on the plot's planting form). */
export async function loadEntries(client: SyncClient): Promise<PhoneEntry[]> {
  const logged = (await client.list("forestry.ops_entry")).filter(live).map((r) => ({
    ...(r as unknown as PhoneEntry), id: String(r.id), quantity: num(r.quantity), mandays: num(r.mandays), workers: num(r.workers),
  }));
  return [...logged, ...(await loadPlantingEntries(client))];
}

async function loadPlantingEntries(client: SyncClient): Promise<PhoneEntry[]> {
  const out: PhoneEntry[] = [];
  for (const stream of ["bamboo", "miombo"] as const) {
    const [plots, plantings, bounds] = await Promise.all([client.list(`${stream}.plot`), client.list(`${stream}.planting`), stream === "bamboo" ? client.list("bamboo.boundary") : Promise.resolve([])]);
    const onPlot = new Set(plots.filter(live).map((p) => String(p.scopeId)));
    const latest = new Map<string, { at: string; ha: number }>();
    for (const b of bounds.filter(live)) {
      const at = String(b.deviceTime ?? ""); const cur = latest.get(String(b.scopeId));
      if (!cur || at > cur.at) latest.set(String(b.scopeId), { at, ha: areaHa(b.geom as Parameters<typeof areaHa>[0]) });
    }
    for (const p of plantings.filter(live)) {
      const siteId = String(p.scopeId);
      if (!onPlot.has(siteId)) continue;
      const e = plantingAsEntry({
        id: String(p.id), siteId, stream, plantedOn: String(p.plantedOn), lines: (p.lines as PlantingLine[] | undefined) ?? [], isGapFilling: !!p.isGapFilling,
        areaHa: num(p.areaPlantedHa) ?? latest.get(siteId)?.ha ?? null, workers: num(p.workers), mandays: num(p.mandays), notes: (p.notes as string | null) ?? null,
      });
      out.push({ ...e, id: e.id });
    }
  }
  return out;
}

export async function loadHse(client: SyncClient): Promise<PhoneHse[]> {
  return (await client.list("forestry.ops_hse")).filter(live).map((r) => ({ ...(r as unknown as PhoneHse), id: String(r.id), quantity: num(r.quantity) }));
}

/** The week's report as the phone sees it (for the "to check" list). */
export function phoneWeek(weekStart: string, cat: { activities: OpsActivity[]; species: OpsSpecies[] }, entries: PhoneEntry[], hse: PhoneHse[], plots: OpsPlot[]) {
  const end = addDays(weekStart, 6);
  return buildWeekReport({ weekStart, activities: cat.activities, species: cat.species, entries: entries.filter((e) => e.workDate <= end), hse: hse.filter((h) => h.occurredOn <= end), plots: new Map(plots.map((p) => [p.siteId, { code: p.code, stream: p.stream }])) });
}
