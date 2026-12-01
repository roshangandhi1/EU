"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isLocale } from "@eu/core/i18n";
import { fa, speciesKey, type ForestryStream, type SpeciesOption } from "@eu/forestry";
import { loadSettings, saveStreamSettings } from "@eu/forestry/server";
import { db } from "@/lib/http";
import { entities, permissions } from "@/lib/registry";
import { currentPrincipal } from "@/lib/session";

/**
 * Save a stream's species list and sampling rule: the single place both are edited (Roshan,
 * 1 Dec 2026). Species rows keep their key once created, so records that use them keep their names.
 */
export async function saveForestrySettingsAction(fd: FormData) {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const locale = s("locale");
  if (!isLocale(locale)) redirect("/fr");
  const raw = s("stream");
  if (raw !== "bamboo" && raw !== "miombo") redirect(`/${locale}`);
  const stream = raw as ForestryStream;
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  const path = `/${locale}/forestry/${stream}/settings`;
  const back = (q: Record<string, string>): never => redirect(`${path}?${new URLSearchParams(q)}`);
  if (!permissions.can(me.user, fa(stream, "settings.write"), { stream })) back({ error: "forbidden" });

  const current = await loadSettings(db(), stream);
  const rows = Number(s("rows")) || 0;
  const list: SpeciesOption[] = [];
  for (let i = 0; i < Math.min(rows, 100); i++) {
    const latin = s(`latin:${i}`).replace(/\s+/g, " ");
    if (!latin || fd.get(`remove:${i}`)) continue;
    const key = s(`key:${i}`) || speciesKey(latin);
    if (!key) back({ error: "invalid" });
    const was = current.speciesList.find((x) => x.key === key);
    const en = s(`en:${i}`);
    const frName = s(`fr:${i}`);
    list.push({ key, latin, ...(en ? { en } : {}), ...(frName ? { fr: frName } : {}), ...(was?.native === false ? { native: false } : {}) });
  }
  if (list.length === 0) back({ error: "invalid" });
  if (new Set(list.map((x) => x.latin.toLowerCase())).size !== list.length) back({ error: "species_duplicate" });

  const num = (k: string) => Number(s(k).replace(/[\s ]/g, "").replace(",", "."));
  const haPerSamplePoint = num("haPerSamplePoint");
  const minSamplesPerPlot = num("minSamplesPerPlot");
  const maxSamplesPerPlot = num("maxSamplesPerPlot");
  const sampleRadiusM = num("sampleRadiusM");
  const ok = haPerSamplePoint > 0 && haPerSamplePoint <= 10_000 && sampleRadiusM > 0 && sampleRadiusM <= 100
    && Number.isInteger(minSamplesPerPlot) && minSamplesPerPlot >= 1 && Number.isInteger(maxSamplesPerPlot) && maxSamplesPerPlot >= minSamplesPerPlot && maxSamplesPerPlot <= 10_000;
  if (!ok) back({ error: "invalid" });

  const r = await saveStreamSettings(
    { db: db(), user: me.user, deviceId: me.deviceId ?? `web:${me.user.id}`, permissions, entities },
    stream,
    { speciesList: list, haPerSamplePoint, minSamplesPerPlot, maxSamplesPerPlot, sampleRadiusM },
  );
  revalidatePath(`/${locale}/forestry/${stream}`, "layout");
  if (r.ok) back({ ok: "saved" });
  back({ error: r.ok ? "" : r.reason });
}
