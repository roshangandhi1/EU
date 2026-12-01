import {
  activeOn, formatScore, markIndex, maxFor, periodsOf, planMarks, readScore, resolveScheme, resolveSubjects, usesSemesters, type ScoreInput,
} from "@eu/schools/mobile";
import { colors, space } from "@eu/core/tokens";
import { useContext, useMemo, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { saveErrorKey } from "../../errors";
import { LocaleContext, useT } from "../../i18n";
import type { Session } from "../../session";
import { Button, Card, Chips, groupItemStyle, Header, Notice, Page, Segmented, Toast, Txt, useDialog, useLeaveGuard } from "../../ui";
import { currentYear, live, studentName, today, type SchoolData } from "./data";
import { ACCENT, classLabel, longLabels, schoolLevels, schoolName } from "./parts";

type Ok = Exclude<ScoreInput, { kind: "error" }>;

/**
 * Marks entry on the phone (headteacher): choose a class, a period or exam and a subject, then type
 * each pupil's points ("a" for absent). Same rules and records as the web grid; saved on the phone
 * and synced. Primary classes run on trimesters, secondary on semesters, as the school's scheme says.
 */
export function Marks({ session, data, onBack }: { session: Session; data: SchoolData; onBack: () => void }) {
  const t = useT();
  const { locale } = useContext(LocaleContext);
  const { ask, node: dialog } = useDialog();
  const date = today();
  const year = currentYear(data, date);
  const LV = schoolLevels(data.school);
  const site = data.school.siteId;
  const classes = live(data.classes).filter((c) => c.academicYearId === year?.id).sort((a, b) => a.level - b.level || a.section.localeCompare(b.section));
  const shifts = new Set(classes.map((c) => c.shift)).size;
  const [classId, setClassId] = useState<string>(classes[0]?.id ?? "");
  const cls = classes.find((c) => c.id === classId);
  const scheme = cls ? resolveScheme(data.gradingSchemes as never, site, cls.level, usesSemesters(LV, cls.level)).scheme : null;
  const periods = scheme ? periodsOf(scheme) : [];
  const subjects = cls ? resolveSubjects(data.subjects as never, site, cls.level, locale).subjects : [];
  const [periodKey, setPeriodKey] = useState<string>("");
  const [subjectCode, setSubjectCode] = useState<string>("");
  const period = periods.find((p) => p.key === periodKey) ?? periods[0];
  const subject = subjects.find((s) => s.code === subjectCode) ?? subjects[0];
  const max = subject && period && scheme ? maxFor(subject, period, scheme) : 0;
  const idx = useMemo(() => (cls ? markIndex(data.marks as never, cls.id) : new Map()), [data.marks, cls]);
  const roster = useMemo(() => {
    const byId = new Map(data.students.map((s) => [s.id, s]));
    return activeOn(data.enrolments, date, data.years).filter((e) => e.classId === classId).map((e) => byId.get(e.studentId)).filter((s): s is NonNullable<typeof s> => !!s && !s.voidedAt)
      .sort((a, b) => studentName(a).localeCompare(studentName(b)));
  }, [data.students, data.enrolments, classId]); // eslint-disable-line react-hooks/exhaustive-deps

  const key = (sid: string) => `${sid}|${subject?.code}|${period?.key}`;
  const shown = (sid: string) => {
    const m = idx.get(key(sid)) as { score: number | null; absent: boolean } | undefined;
    return !m ? "" : m.absent ? "a" : m.score != null ? formatScore(m.score, locale) : "";
  };
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const dirty = Object.keys(typed).length > 0;
  const reset = (f: () => void) => void (dirty ? ask({ title: t("ux.leaveTitle"), message: t("ux.leaveBody"), actions: [{ label: t("ux.keepEditing"), value: false, kind: "primary" }, { label: t("ux.discardTaps"), value: true, kind: "danger" }] }).then((ok) => { if (ok) { setTyped({}); f(); } }) : f());

  const inputs = roster.map((s) => ({ s, raw: typed[s.id] ?? shown(s.id), parsed: readScore(typed[s.id] ?? shown(s.id), max) }));
  const errors = inputs.filter((x) => x.parsed.kind === "error").length;

  const save = async () => {
    if (busy || !cls || !subject || !period || errors) return;
    const cells = inputs.filter((x) => x.s.id in typed).map((x) => ({ studentId: x.s.id, subject: subject.code, period: period.key, input: x.parsed as Ok }));
    const ops = planMarks(idx as never, cls.id, cells);
    setBusy(true);
    setFailed(null);
    try {
      for (const o of ops) {
        if (o.op === "create") await session.client.create("school.mark", site, o.fields as unknown as Record<string, unknown>);
        else if (o.op === "update") await session.client.update("school.mark", o.id, o.fields as Record<string, unknown>);
        else await session.client.void("school.mark", o.id, "cleared");
      }
      await session.localSaved();
      void session.syncNow();
      setTyped({});
      setToast(t("schools.fb.marksSaved", { n: ops.length }));
    } catch (err) {
      setFailed(t(saveErrorKey(err)));
    } finally {
      setBusy(false);
    }
  };

  const back = useLeaveGuard(dirty, onBack, ask);
  const header = <Header title={t("schools.fb.marksPhone")} subtitle={schoolName(data.school)} onBack={back} backLabel={t("schools.mobile.back")} accent={ACCENT} />;
  if (!year || classes.length === 0) return <Page header={header}><Notice tone="warning">{t(year ? "schools.mobile.noClasses" : "schools.mobile.needYear")}</Notice></Page>;
  const pLabel = (k: string) => (k.startsWith("Ex") ? `${t("schools.fb.exam")} ${k.slice(2)}` : k);

  return (
    <Page
      header={header}
      toast={<Toast message={toast} onHide={() => setToast(null)} />}
      footer={<Button icon="check" label={t("schools.fb.saveMarks")} onPress={() => void save()} disabled={!dirty || errors > 0} busy={busy} flex={1} />}
    >
      {failed && <Notice tone="critical">{failed}</Notice>}
      <Txt variant="small" tone="muted">{t("schools.fb.marksPick")}</Txt>
      <View style={{ gap: 6 }}>
        <Txt variant="label">{t("schools.common.class")}</Txt>
        <Segmented columns={Math.min(classes.length, shifts > 1 || longLabels(classes.map((c) => classLabel(c, shifts, t, LV))) ? 2 : 3)} value={classId}
          onChange={(v) => reset(() => { setClassId(v); setPeriodKey(""); setSubjectCode(""); })} options={classes.map((c) => ({ value: c.id, label: classLabel(c, shifts, t, LV) }))} />
      </View>
      {periods.length > 0 && (
        <View style={{ gap: 6 }}>
          <Txt variant="label">{t("schools.fb.period")}</Txt>
          <Segmented small columns={Math.min(periods.length, scheme && scheme.terms.length === 2 ? 3 : 3)} value={period?.key ?? ""} onChange={(v) => reset(() => setPeriodKey(v))}
            options={periods.map((p) => ({ value: p.key, label: pLabel(p.key) }))} />
        </View>
      )}
      {subjects.length === 0 ? <Notice tone="warning">{t("schools.fb.marksNoScheme")}</Notice> : (
        <View style={{ gap: 6 }}>
          <Txt variant="label">{t("schools.fb.subject")}</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chips options={subjects.map((s) => ({ value: s.code, label: s.name }))} selected={[subject?.code ?? ""]} onToggle={(v) => reset(() => setSubjectCode(v))} />
          </ScrollView>
        </View>
      )}
      {subject && period && (
        <Card>
          <Txt weight={700}>{`${subject.name} · ${pLabel(period.key)} · ${t("schools.fb.marksMax", { max })}`}</Txt>
          <Txt variant="small" tone="muted">{t("schools.fb.marksHint")}</Txt>
        </Card>
      )}
      {subject && period && roster.length === 0 && <Notice tone="muted">{t("ux.noPupilsInClass")}</Notice>}
      {subject && period && roster.length > 0 && (
        <View>
          {inputs.map(({ s, raw, parsed }, i) => (
            <View key={s.id} style={[groupItemStyle(i, inputs.length), { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: 8 }]}>
              <View style={{ flex: 1 }}>
                <Txt weight={600} lines={1}>{studentName(s)}</Txt>
                {parsed.kind === "error" ? <Txt variant="small" tone="critical">{parsed.error === "range" ? t("schools.fb.marksTooHigh", { max }) : t("schools.fb.badNumber")}</Txt>
                  : parsed.kind === "absent" ? <Txt variant="small" tone="muted">{t("schools.fb.absent")}</Txt> : null}
              </View>
              <TextInput
                value={raw}
                onChangeText={(v) => setTyped((cur) => ({ ...cur, [s.id]: v }))}
                keyboardType="default"
                autoCapitalize="none"
                accessibilityLabel={`${studentName(s)} – ${subject.name}`}
                placeholder="–"
                maxLength={6}
                style={{
                  width: 76, height: 48, borderWidth: 1.5, borderRadius: 10, textAlign: "center", fontSize: 18, fontWeight: "700",
                  borderColor: parsed.kind === "error" ? colors.statusCritical : s.id in typed ? colors.gcGreen : colors.border, backgroundColor: "#fff", color: colors.text,
                }}
              />
              <Txt tone="muted" style={{ width: 34 }}>{`/${max}`}</Txt>
            </View>
          ))}
        </View>
      )}
      {dialog}
    </Page>
  );
}
