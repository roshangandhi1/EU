import { isPlotRecordActivity, opsEntrySchema, type OpsActivity, type OpsSection, type OpsSpecies } from "@eu/forestry/mobile";
import { colors } from "@eu/core/tokens";
import { useContext, useState } from "react";
import { View } from "react-native";
import { saveErrorKey } from "../../errors";
import { LocaleContext, useT } from "../../i18n";
import type { Session } from "../../session";
import { Button, Card, Chips, DateField, Field, GroupLabel, Header, ListGroup, ListRow, Notice, Page, Section, Segmented, Txt, useDialog, useLeaveGuard } from "../../ui";
import { localToday } from "../location";
import { OPS_SCOPE, type OpsPlot, type PhoneEntry } from "./data";

const ACCENT = colors.gcGreen;
const SECTIONS: OpsSection[] = ["nursery", "construction", "field", "bamboo", "miombo", "general"];
/** "2,5" and "2.5" both mean two and a half. */
const parse = (s: string): number | null | undefined => {
  const v = s.replace(/\s/g, "").replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const show = (n: number | null | undefined, locale: string) => (n == null ? "" : locale === "fr" ? String(n).replace(".", ",") : String(n));

/**
 * Log one piece of work (or edit one). First pick the activity, then the form asks only what that
 * activity needs. Saved to the phone's outbox at once, so it works with no signal.
 */
export function WorkForm({ session, activities, species, plots, entry, day, onDone }: {
  session: Session; activities: OpsActivity[]; species: OpsSpecies[]; plots: OpsPlot[]; entry?: PhoneEntry; day: string; onDone: (msg: string | null) => void;
}) {
  const t = useT();
  const { locale } = useContext(LocaleContext);
  const { ask, node: dialog } = useDialog();
  const today = localToday();
  const [key, setKey] = useState<string | null>(entry?.activityKey ?? null);
  const [workDate, setWorkDate] = useState(entry?.workDate ?? day);
  const [plot, setPlot] = useState<string | null>(entry?.plotSiteId ?? null);
  const [where, setWhere] = useState(entry?.locationText ?? "");
  const [spp, setSpp] = useState<string | null>(entry?.speciesKey ?? null);
  const [quantity, setQuantity] = useState(show(entry?.quantity, locale));
  const [workers, setWorkers] = useState(show(entry?.workers, locale));
  const [mandays, setMandays] = useState(show(entry?.mandays, locale));
  // Person-days only matter when people worked part days; otherwise they equal the head count.
  const [partDays, setPartDays] = useState(entry?.mandays != null && entry.mandays !== entry.workers);
  const [method, setMethod] = useState<"mechanical" | "chemical">(entry?.method ?? "mechanical");
  const [note, setNote] = useState(entry?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const a = activities.find((x) => x.key === key);
  const name = (x: OpsActivity) => (locale === "fr" ? x.nameFr : x.nameEn);
  const dirty = !entry && !!key;
  const back = useLeaveGuard(dirty, () => onDone(null), ask);

  if (!a) {
    // Step 1: which activity, grouped like the weekly report.
    return (
      <Page header={<Header title={t(entry ? "forestry.ops.m.edit" : "forestry.ops.m.new")} subtitle={t("forestry.ops.m.choose_activity")} onBack={() => onDone(null)} backLabel={t("forestry.ops.m.back")} accent={ACCENT} />}>
        {SECTIONS.map((sec) => {
          const list = activities.filter((x) => x.section === sec && !isPlotRecordActivity(x.key));
          if (!list.length) return null;
          return (
            <View key={sec} style={{ gap: 6 }}>
              <GroupLabel>{t(`forestry.ops.section.${sec}`)}</GroupLabel>
              <ListGroup>
                {list.map((x) => (
                  <ListRow key={x.key} title={name(x)} detail={x.unit === "none" ? t("forestry.ops.unit.none") : t(`forestry.ops.unit.${x.unit}`)} chevron
                    onPress={() => { setKey(x.key); if (x.location === "nursery" && !where) setWhere(t("forestry.ops.section.nursery")); }} />
                ))}
              </ListGroup>
            </View>
          );
        })}
        <Txt variant="small" tone="muted">{t("forestry.ops.entries.planting_hint")}</Txt>
      </Page>
    );
  }

  const plotChoices = plots.filter((p) => !a.plotStream || p.stream === a.plotStream);
  const unit = t(`forestry.ops.unit.${a.unit}`);

  const save = async () => {
    if (saving) return;
    setError(null);
    const errs: Record<string, string> = {};
    const q = parse(quantity), w = parse(workers), m = partDays ? parse(mandays) : null;
    if (a.location === "plot" && !plot) errs.plot = t("forestry.ops.m.need_plot");
    if (q === undefined) errs.quantity = t("forestry.ops.m.need_number");
    if (w === undefined || (w != null && !Number.isInteger(w))) errs.workers = t("forestry.ops.m.need_number");
    if (m === undefined) errs.mandays = t("forestry.ops.m.need_number");
    if (w == null && m == null && !errs.workers && !errs.mandays) errs.workers = t("forestry.ops.m.need_labour");
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const parsed = opsEntrySchema.safeParse({
      workDate, activityKey: a.key,
      plotSiteId: a.location === "plot" ? plot : null,
      locationText: a.location === "plot" || a.location === "none" ? null : where.trim() || null,
      speciesKey: a.needsSpecies ? spp : null,
      quantity: a.unit === "none" ? null : q,
      workers: w, mandays: m,
      method: a.asksMethod ? method : null,
      note: note.trim() || null,
      photos: ((entry as { photos?: string[] } | undefined)?.photos) ?? [],
    });
    if (!parsed.success) return setError(t("forestry.ops.m.invalid"));
    setSaving(true);
    try {
      if (entry) await session.client.update("forestry.ops_entry", entry.id, parsed.data);
      else await session.client.create("forestry.ops_entry", OPS_SCOPE, parsed.data);
      await session.localSaved();
      void session.syncNow();
      onDone(t("forestry.ops.m.saved"));
    } catch (e) {
      setError(t(saveErrorKey(e)));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!entry) return;
    const ok = await ask({ title: t("forestry.ops.m.delete_confirm"), actions: [{ label: t("forestry.ops.cancel"), value: false, kind: "secondary" as const }, { label: t("forestry.ops.m.delete"), value: true, kind: "danger" as const }] });
    if (!ok) return;
    await session.client.void("forestry.ops_entry", entry.id, "Deleted on the phone");
    await session.localSaved();
    void session.syncNow();
    onDone(t("forestry.ops.m.deleted"));
  };

  return (
    <Page
      header={<Header title={name(a)} subtitle={t(`forestry.ops.section.${a.section}`)} onBack={entry ? () => onDone(null) : back} backLabel={t("forestry.ops.m.back")} accent={ACCENT}
 />}
      footer={<Button icon="check" label={t("forestry.ops.m.save")} onPress={() => void save()} busy={saving} flex={1} />}
    >
      {dialog}
      {error && <Notice tone="critical">{error}</Notice>}
      {!entry && <ListGroup><ListRow title={name(a)} detail={t("forestry.ops.m.change_activity")} chevron onPress={() => setKey(null)} /></ListGroup>}
      <DateField label={t("forestry.ops.col.date")} value={workDate} onChange={setWorkDate} max={today} todayLabel={t("app.today")} yesterdayLabel={t("app.yesterday")} />

      {a.location === "plot" && (
        <Section title={t("forestry.ops.m.plot")}>
          {plotChoices.length === 0 ? <Notice tone="warning">{t("forestry.ops.m.no_plots")}</Notice> : (
            <Segmented options={plotChoices.map((p) => ({ value: p.siteId, label: p.code.replace(/^DEMO-/, "") }))} value={plot} onChange={(v) => { setPlot(v); setErrors({ ...errors, plot: "" }); }} columns={3} small />
          )}
          {errors.plot ? <Txt variant="small" tone="critical">{errors.plot}</Txt> : null}
        </Section>
      )}
      {a.location !== "plot" && a.location !== "none" && (
        <Field label={t("forestry.ops.m.where")} value={where} onChangeText={setWhere} maxLength={120} />
      )}
      {a.needsSpecies && (
        <Section title={t("forestry.ops.m.species")}>
          <Chips options={[...species.map((x) => ({ value: x.key, label: x.name })), { value: "__none", label: t("forestry.ops.m.no_species") }]}
            selected={spp ? [spp] : ["__none"]} onToggle={(v) => setSpp(v === "__none" ? null : v)} />
        </Section>
      )}
      <Card>
        {a.unit !== "none" && (
          <Field label={t("forestry.ops.m.quantity", { unit })} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" suffix={unit} error={errors.quantity} big />
        )}
        <Field label={t("forestry.ops.m.workers")} value={workers} onChangeText={setWorkers} keyboardType="number-pad" error={errors.workers} big />
        {partDays ? (
          <>
            <Field label={t("forestry.ops.m.mandays")} value={mandays} onChangeText={setMandays} keyboardType="decimal-pad" error={errors.mandays} big />
            <Txt variant="small" tone="muted">{t("forestry.ops.m.mandays_hint")}</Txt>
            <Button kind="ghost" label={t("forestry.ops.m.full_days")} onPress={() => { setPartDays(false); setMandays(""); }} />
          </>
        ) : (
          <Button kind="ghost" icon="plus" label={t("forestry.ops.m.part_days")} onPress={() => setPartDays(true)} />
        )}
      </Card>
      {a.asksMethod && (
        <Section title={t("forestry.ops.m.method")} hint={a.section === "bamboo" ? t("forestry.ops.m.bamboo_mechanical") : undefined}>
          <Segmented options={[{ value: "mechanical" as const, label: t("forestry.ops.method.mechanical") }, { value: "chemical" as const, label: t("forestry.ops.method.chemical") }]} value={method} onChange={setMethod} />
        </Section>
      )}
      <Field label={t("forestry.ops.m.note")} value={note} onChangeText={setNote} maxLength={1000} multiline />
      {entry && <Button kind="danger" icon="x" label={t("forestry.ops.m.delete")} onPress={() => void remove()} />}
    </Page>
  );
}
