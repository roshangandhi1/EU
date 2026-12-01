import { streamAccent } from "@eu/core/tokens";
import { areaHa, defaultSettings, plantedArea, plantingEventSchema, plantingRules, speciesLabel, type ForestryStream } from "@eu/forestry/mobile";
import { useContext, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useDraft } from "../../drafts";
import { saveErrorKey } from "../../errors";
import { LocaleContext, useT } from "../../i18n";
import type { Session } from "../../session";
import { Anchor, Button, Chips, DateField, Field, Header, IconButton, NumberField, Notice, Page, Section, Segmented, Txt, useDialog, useFormScroll, useLeaveGuard } from "../../ui";
import { GpsStatus } from "../gps";
import { localToday, useGps, type Fix } from "../location";
import { PhotoStrip } from "../photos";
import { loadSpecies, type PlotLite, type SpeciesOption } from "./data";

interface Line {
  species: string;
  /** Plants per ha (bamboo) or plants counted (miombo), as typed. */
  count: string;
}

interface PlantingDraft {
  plantedOn: string;
  lines: Line[];
  gapFilling: boolean;
  team: string;
  notes: string;
  photos: string[];
  fix: Fix | null;
  /** Bamboo: hectares this planting covered, as typed (blank = whole plot). */
  area?: string;
  /** People on the job and, only for part days, person-days, as typed (weekly forestry report). */
  workers?: string;
  mandays?: string;
}

const num = (v: string): number | null | undefined => {
  const x = v.replace(/[\s\u202f]/g, "").replace(",", ".");
  if (!x) return null;
  const n = Number(x);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

/**
 * Record one planting event on a plot. Saved to the phone's outbox at once (append-only), so it
 * works with no signal; it syncs on the next run. Kept as a draft while being filled in.
 */
export function PlantingForm({ session, stream, plot, onDone }: { session: Session; stream: ForestryStream; plot: PlotLite; onDone: (saved: boolean) => void }) {
  const t = useT();
  const { locale } = useContext(LocaleContext);
  const form = useFormScroll();
  const { ask, node: dialog } = useDialog();
  const today = localToday();
  // A plot's species may be stored by key or (older imports) by Latin name; lines use keys.
  const firstSpecies = () => {
    const v = plot.species[0] ?? "";
    return defaultSettings[stream].speciesList.find((o) => o.key === v || o.latin === v)?.key ?? v;
  };
  const firstLine = (): Line[] => [{ species: firstSpecies(), count: "" }];
  // Bamboo: plants per hectare, total from the plot's area, no replacement planting (Roshan, 1 Dec 2026).
  const rules = plantingRules[stream];
  const perHa = rules.entry === "per_ha";
  const ha = useMemo(() => (plot.geom ? areaHa(plot.geom) : 0), [plot.geom]);
  const fmt = (n: number, d = 0) => n.toLocaleString(locale === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: d });
  const [species, setSpecies] = useState<SpeciesOption[]>([...defaultSettings[stream].speciesList]);
  const [plantedOn, setPlantedOn] = useState(today);
  const [lines, setLines] = useState<Line[]>(firstLine);
  const [area, setArea] = useState("");
  const [areaError, setAreaError] = useState<string | null>(null);
  // Blank means the whole plot; a typed figure larger than the plot is capped at the plot.
  const areaTyped = area.trim() === "" ? 0 : Number(area.replace(/[\s\u202f]/g, "").replace(",", "."));
  const haPlanted = plantedArea(ha, areaTyped > 0 ? areaTyped : null);
  const [gapFilling, setGapFilling] = useState(false);
  const [team, setTeam] = useState("");
  const [workers, setWorkers] = useState("");
  const [mandays, setMandays] = useState("");
  const [partDays, setPartDays] = useState(false);
  const [labourError, setLabourError] = useState<{ workers?: string; mandays?: string }>({});
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const gps = useGps();
  const [lineErrors, setLineErrors] = useState<Record<number, { species?: string; count?: string }>>({});
  const [dateError, setDateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void loadSpecies(session.client, stream, defaultSettings[stream].speciesList).then(setSpecies);
  }, [session, stream]);

  const dirty = plantedOn !== today || lines.length > 1 || lines.some((l) => l.count !== "") || gapFilling || !!team.trim() || !!notes.trim() || photos.length > 0 || area.trim() !== "" || !!workers.trim() || !!mandays.trim();
  const draftKey = `planting:${stream}:${plot.scopeId}`;
  const draft = useDraft<PlantingDraft>(session, draftKey, { plantedOn, lines, gapFilling, team, notes, photos, fix: gps.fix, area, workers, mandays }, dirty, (d, recovered) => {
    if (d) {
      setPlantedOn(d.plantedOn); setLines(d.lines.length ? d.lines : firstLine()); setGapFilling(d.gapFilling); setTeam(d.team); setNotes(d.notes); setArea(d.area ?? "");
      setWorkers(d.workers ?? ""); setMandays(d.mandays ?? ""); setPartDays(!!d.mandays);
      if (d.fix) gps.setFix(d.fix);
    }
    setPhotos([...(d?.photos ?? []), ...recovered.map((r) => r.fileId)]);
  });

  // Take a fix as the form opens (unless the draft had one); the planter can retake it.
  useEffect(() => {
    if (draft.ready && !gps.fix) void gps.locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.ready]);

  const label = (o: SpeciesOption) => speciesLabel(o, locale);
  const setLine = (i: number, patch: Partial<Line>) => {
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    if (lineErrors[i]) setLineErrors({ ...lineErrors, [i]: { ...lineErrors[i], ...(patch.species !== undefined ? { species: undefined } : {}), ...(patch.count !== undefined ? { count: undefined } : {}) } });
  };
  const count = (l: Line) => Number(l.count.replace(/\s/g, ""));

  const save = async () => {
    if (saving) return;
    setError(null);
    const errs: Record<number, { species?: string; count?: string }> = {};
    const seen = new Set<string>();
    lines.forEach((l, i) => {
      const e: { species?: string; count?: string } = {};
      if (!l.species) e.species = t("ux.chooseSpecies");
      else if (seen.has(l.species)) e.species = t("ux.speciesTwice");
      seen.add(l.species);
      if (!l.count.trim() || !Number.isInteger(count(l)) || count(l) <= 0) e.count = t("ux.countNeeded");
      if (e.species || e.count) errs[i] = e;
    });
    setLineErrors(errs);
    const aBad = perHa && area.trim() !== "" && !(areaTyped > 0) ? t("forestry.m.area_bad") : null;
    setAreaError(aBad);
    if (aBad) return form.scrollTo("lines");
    const badDate = plantedOn > today ? t("ux.dateFuture") : null;
    setDateError(badDate);
    if (badDate) return form.scrollTo("date");
    if (Object.keys(errs).length) return form.scrollTo("lines");
    const w = num(workers), m = partDays ? num(mandays) : null;
    const lErr = {
      ...(w === undefined || (w != null && !Number.isInteger(w)) ? { workers: t("forestry.ops.m.need_number") } : {}),
      ...(m === undefined ? { mandays: t("forestry.ops.m.need_number") } : {}),
    };
    setLabourError(lErr);
    if (lErr.workers || lErr.mandays) return form.scrollTo("people");
    const parsed = plantingEventSchema.safeParse({
      plantedOn: plantedOn.trim(),
      lines: lines.map((l) => (perHa ? { species: l.species, perHa: count(l) } : { species: l.species, count: count(l) })),
      isGapFilling: rules.replacement && gapFilling,
      areaPlantedHa: perHa && areaTyped > 0 && (ha === 0 || Math.abs(areaTyped - ha) >= 0.005) ? Math.round(areaTyped * 100) / 100 : null,
      team: team.trim() || null,
      workers: w ?? null,
      mandays: m != null ? Math.round(m * 10) / 10 : null,
      notes: notes.trim() || null,
      photos,
      gpsLat: gps.fix?.lat ?? null,
      gpsLng: gps.fix?.lng ?? null,
      gpsAccuracyM: gps.fix?.accuracyM ?? null,
    });
    if (!parsed.success) {
      console.warn("planting invalid", parsed.error.issues);
      return setError(t("forestry.m.invalid"));
    }
    setSaving(true);
    try {
      await session.client.create(`${stream}.planting`, plot.scopeId, parsed.data);
      await draft.clear();
      await session.localSaved();
      void session.syncNow();
      onDone(true);
    } catch (e) {
      setError(t(saveErrorKey(e)));
      setSaving(false);
    }
  };

  const back = useLeaveGuard(dirty, () => void draft.clear().then(() => onDone(false)), ask);
  const entered = lines.reduce((n, l) => n + (count(l) || 0), 0);
  const total = perHa ? Math.round(entered * haPlanted) : entered;

  return (
    <Page
      form={form}
      header={<Header title={t("forestry.planting.new")} subtitle={`${t("forestry.plot")} ${plot.code} · ${plot.village}`} onBack={back} backLabel={t("forestry.m.back")} accent={streamAccent[stream]} />}
      footer={<Button icon="check" label={total > 0 ? t("ux.savePlanting", { n: fmt(total) }) : t(perHa ? "forestry.m.save_per_ha" : "forestry.m.save")} onPress={() => void save()} busy={saving} flex={1} />}
    >
      {draft.restoredAt && <Notice tone="info" title={t("ux.draftRestored")}>{t("ux.draftRestoredBody")}</Notice>}
      {error && <Notice tone="critical">{error}</Notice>}
      <Anchor form={form} name="date">
        <DateField label={t("forestry.planting.date")} value={plantedOn} onChange={(d) => { setPlantedOn(d); setDateError(null); }} max={today} todayLabel={t("app.today")} yesterdayLabel={t("app.yesterday")} />
        {dateError ? <Txt variant="small" tone="critical">{dateError}</Txt> : null}
      </Anchor>

      <Anchor form={form} name="lines">
        <Section title={t("ux.whatPlanted")}>
          {perHa ? (
            <Field label={t("forestry.m.area_planted")} value={area} onChangeText={(v) => { setArea(v); setAreaError(null); }} keyboardType="decimal-pad"
              placeholder={ha > 0 ? fmt(ha, 2) : undefined} suffix="ha" error={areaError}
              hint={ha > 0 ? t("forestry.m.area_planted_hint", { ha: fmt(ha, 2) }) : undefined} />
          ) : null}
          {lines.map((line, i) => (
            <View key={i} style={[s.line, i > 0 && s.lineNext]}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Txt variant="label" style={{ flex: 1 }}>{t("forestry.planting.species")}{lines.length > 1 ? ` ${i + 1}` : ""}</Txt>
                {lines.length > 1 && <IconButton icon="x" label={t("forestry.m.remove")} onPress={() => { setLines(lines.filter((_, j) => j !== i)); setLineErrors({}); }} />}
              </View>
              <Chips options={species.map((o) => ({ value: o.key, label: label(o) }))} selected={[line.species]} onToggle={(v) => setLine(i, { species: v })} />
              {lineErrors[i]?.species ? <Txt variant="small" tone="critical">{lineErrors[i]!.species}</Txt> : null}
              <NumberField label={t(perHa ? "forestry.m.per_ha" : "forestry.planting.count")} value={line.count} onChange={(v) => setLine(i, { count: v })} step={10} />
              {perHa && count(line) > 0 && haPlanted > 0 ? <Txt variant="small" tone="muted">{t("forestry.m.per_ha_total", { n: fmt(Math.round(count(line) * haPlanted)), ha: fmt(haPlanted, 2) })}</Txt> : null}
              {lineErrors[i]?.count ? <Txt variant="small" tone="critical">{lineErrors[i]!.count}</Txt> : null}
            </View>
          ))}
          <Button kind="ghost" icon="plus" label={t("forestry.m.add_species")} onPress={() => setLines([...lines, { species: "", count: "" }])} />
          {perHa && ha === 0 ? <Txt variant="small" tone="muted">{t("forestry.m.per_ha_no_area")}</Txt> : null}
        </Section>
      </Anchor>

      {rules.replacement && (
        <Section title={t("forestry.planting.gap_filling")} hint={t("ux.gapHint")}>
          <Segmented value={gapFilling} onChange={setGapFilling} options={[{ value: false, label: t("forestry.m.no") }, { value: true, label: t("forestry.m.yes") }]} />
        </Section>
      )}

      <Anchor form={form} name="people">
        <Section title={t("forestry.ops.m.workers")} hint={t("forestry.m.people_hint")}>
          <Field label={`${t("forestry.ops.m.workers")} (${t("ux.optional")})`} value={workers} onChangeText={(v) => { setWorkers(v); setLabourError({}); }} keyboardType="number-pad" error={labourError.workers} />
          {partDays ? (
            <>
              <Field label={t("forestry.ops.m.mandays")} value={mandays} onChangeText={(v) => { setMandays(v); setLabourError({}); }} keyboardType="decimal-pad" error={labourError.mandays} />
              <Txt variant="small" tone="muted">{t("forestry.ops.m.mandays_hint")}</Txt>
              <Button kind="ghost" label={t("forestry.ops.m.full_days")} onPress={() => { setPartDays(false); setMandays(""); }} />
            </>
          ) : (
            <Button kind="ghost" icon="plus" label={t("forestry.ops.m.part_days")} onPress={() => setPartDays(true)} />
          )}
        </Section>
      </Anchor>

      <Section title={t("ux.notesPhotos")}>
        <Field label={`${t("forestry.m.team")} (${t("ux.optional")})`} value={team} onChangeText={setTeam} />
        <Field label={`${t("forestry.m.notes")} (${t("ux.optional")})`} value={notes} onChangeText={setNotes} multiline />
        <PhotoStrip session={session} entity={`${stream}.planting`} scopeId={plot.scopeId} ids={photos} onChange={setPhotos} hint={t("forestry.m.photo_hint")} draftKey={draftKey} />
        <GpsStatus fix={gps.fix} locating={gps.locating} problem={gps.problem} onRetry={() => void gps.locate()} />
      </Section>
      {dialog}
    </Page>
  );
}

const s = StyleSheet.create({
  line: { gap: 12 },
  lineNext: { borderTopWidth: 1, borderTopColor: "#E4E8E1", paddingTop: 12 },
});
