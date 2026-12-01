import { addDays, plantingIdOf, weekStartOf, type OpsActivity, type OpsSpecies } from "@eu/forestry/mobile";
import { colors } from "@eu/core/tokens";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { LocaleContext, useT } from "../../i18n";
import type { Session } from "../../session";
import { Button, Card, DateField, EmptyState, GroupLabel, Header, ListGroup, ListRow, Notice, Page, Stat, StatusChip, Toast, Txt } from "../../ui";
import { localToday } from "../location";
import { loadCatalogue, loadEntries, loadHse, loadPlots, phoneWeek, type OpsPlot, type PhoneEntry, type PhoneHse } from "./data";
import { HseForm } from "./HseForm";
import { WorkForm } from "./WorkForm";

const ACCENT = colors.gcGreen;

/** Lesley's daily log: pick the day, see what is logged, add work or an HSE item. Works offline. */
export function OpsHome({ session, onBack }: { session: Session; onBack: () => void }) {
  const t = useT();
  const { locale } = useContext(LocaleContext);
  const fmt = (n: number, d = 1) => n.toLocaleString(locale === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: d });
  const today = localToday();
  const [day, setDay] = useState(today);
  const [cat, setCat] = useState<{ activities: OpsActivity[]; species: OpsSpecies[] } | null>(null);
  const [plots, setPlots] = useState<OpsPlot[]>([]);
  const [entries, setEntries] = useState<PhoneEntry[]>([]);
  const [hse, setHse] = useState<PhoneHse[]>([]);
  const [mode, setMode] = useState<{ kind: "work"; entry?: PhoneEntry } | { kind: "hse" } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const reload = useCallback(() => {
    void Promise.all([loadCatalogue(session.client), loadPlots(session.client), loadEntries(session.client), loadHse(session.client)]).then(([c, p, e, h]) => {
      setCat(c); setPlots(p); setEntries(e); setHse(h);
    });
  }, [session]);
  useEffect(reload, [reload, session.changes]);

  const week = weekStartOf(day);
  const report = useMemo(() => (cat ? phoneWeek(week, cat, entries, hse, plots) : null), [cat, week, entries, hse, plots]);
  if (!cat) return <Page header={<Header title={t("forestry.ops.m.title")} onBack={onBack} backLabel={t("forestry.ops.m.back")} accent={ACCENT} />}><Txt tone="muted">…</Txt></Page>;

  const done = (msg: string | null) => { setMode(null); if (msg) setFlash(msg); reload(); };
  if (mode?.kind === "work") return <WorkForm session={session} activities={cat.activities} species={cat.species} plots={plots} entry={mode.entry} day={day} onDone={done} />;
  if (mode?.kind === "hse") return <HseForm session={session} day={day} onDone={done} />;

  const acts = new Map(cat.activities.map((a) => [a.key, a]));
  const name = (k: string) => { const a = acts.get(k); return a ? (locale === "fr" ? a.nameFr : a.nameEn) : k; };
  const plotCode = new Map(plots.map((p) => [p.siteId, p.code]));
  const spp = new Map(cat.species.map((s) => [s.key, s.name]));
  const todays = entries.filter((e) => e.workDate === day);
  const todaysHse = hse.filter((h) => h.occurredOn === day);
  const lu = todays.reduce((s, e) => s + (e.mandays ?? e.workers ?? 0), 0);
  const daysLogged = new Set(entries.filter((e) => e.workDate >= week && e.workDate < addDays(week, 6)).map((e) => e.workDate)).size;
  const sections = [...new Set(todays.map((e) => acts.get(e.activityKey)?.section ?? "general"))];
  const gaps = (report?.gaps ?? []).filter((g) => g.kind !== "empty_day" || g.date < today);
  const detail = (e: PhoneEntry) => {
    const a = acts.get(e.activityKey);
    const parts = [
      e.quantity != null && a && a.unit !== "none" ? `${fmt(e.quantity, 2)} ${t(`forestry.ops.unit.${a.unit}`)}` : null,
      e.plotSiteId ? plotCode.get(e.plotSiteId) ?? "?" : e.locationText,
      e.speciesKey ? spp.get(e.speciesKey) ?? e.speciesKey : null,
      `${fmt(e.mandays ?? e.workers ?? 0)} ${t("forestry.ops.lu")}`,
      e.method ? t(`forestry.ops.method.${e.method}`) : null,
    ];
    return parts.filter(Boolean).join(" · ");
  };
  const dayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <Page
      header={<Header title={t("forestry.ops.m.title")} subtitle={t("forestry.ops.m.subtitle")} onBack={onBack} backLabel={t("forestry.ops.m.back")} accent={ACCENT} />}
      footer={<Button icon="plus" label={t("forestry.ops.m.log_work")} onPress={() => setMode({ kind: "work" })} flex={1} />}
      toast={<Toast message={flash} onHide={() => setFlash(null)} />}
    >
      <DateField label={t("forestry.ops.m.day")} value={day} onChange={setDay} max={today} todayLabel={t("app.today")} yesterdayLabel={t("app.yesterday")} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Stat value={fmt(lu)} label={t("forestry.ops.m.day_labour")} />
        <Stat value={todays.length} label={t("forestry.ops.m.day_entries")} />
        <Stat value={`${daysLogged}/6`} label={t("forestry.ops.m.week_days")} />
      </View>

      {todays.length === 0 ? (
        <Card>
          <EmptyState icon="clipboard" color={ACCENT} title={t("forestry.ops.m.nothing_today")}>
            <Txt center tone="muted">{t("forestry.ops.m.nothing_today_hint")}</Txt>
          </EmptyState>
        </Card>
      ) : sections.map((sec) => (
        <View key={sec} style={{ gap: 6 }}>
          <GroupLabel>{t(`forestry.ops.section.${sec}`)}</GroupLabel>
          <ListGroup>
            {todays.filter((e) => (acts.get(e.activityKey)?.section ?? "general") === sec).map((e) => (
              <ListRow key={e.id} title={name(e.activityKey)} detail={plantingIdOf(e.id) ? `${detail(e)} · ${t("forestry.ops.entries.from_plot")}` : detail(e)}
                chevron={!plantingIdOf(e.id)} onPress={plantingIdOf(e.id) ? undefined : () => setMode({ kind: "work", entry: e })}
                status={(acts.get(e.activityKey)?.needsSpecies && !e.speciesKey) || (e.workers == null && e.mandays == null) ? <StatusChip label={t("forestry.ops.missing")} tone="warning" /> : undefined} />
            ))}
          </ListGroup>
        </View>
      ))}

      <View style={{ gap: 6 }}>
        <GroupLabel>{t("forestry.ops.m.hse_today")}</GroupLabel>
        {todaysHse.length > 0 && (
          <ListGroup>
            {todaysHse.map((h) => (
              <ListRow key={h.id} title={h.item} detail={[t(`forestry.ops.hse.kind.${h.kind}`), h.quantity != null ? `${fmt(h.quantity, 2)} ${h.unit ?? ""}`.trim() : null, h.locationText].filter(Boolean).join(" · ")}
                tone={h.kind === "incident" ? "critical" : undefined} />
            ))}
          </ListGroup>
        )}
        <Button kind="secondary" icon="alert" label={t("forestry.ops.m.report_hse")} onPress={() => setMode({ kind: "hse" })} />
      </View>

      {report && (
        <Card>
          <Txt variant="heading">{t("forestry.ops.m.week_title")}</Txt>
          <Txt tone="muted">{t("forestry.ops.m.week_status", { from: dayName(week), entries: report.entryCount, lu: fmt(report.labour.total) })}</Txt>
          {gaps.length === 0 ? <Notice tone="good">{t("forestry.ops.m.all_complete")}</Notice> : (
            <Notice tone="warning" title={t("forestry.ops.m.to_check", { n: gaps.length })}>
              {gaps.slice(0, 8).map((g, i) => (
                <Txt key={i} variant="small">• {t(`forestry.ops.gaps.${g.kind}`, { activity: name(g.activityKey ?? ""), date: dayName(g.date) })}</Txt>
              ))}
            </Notice>
          )}
        </Card>
      )}
    </Page>
  );
}
