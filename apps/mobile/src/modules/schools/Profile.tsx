import {
  activeOn, classResults, enrolmentBalance, formatCdf, markIndex, newestFirst, periodsOf, receiptLabel, resolveScheme, resolveSubjects, usesSemesters,
  type Sex,
} from "@eu/schools/mobile";
import { colors, space } from "@eu/core/tokens";
import { useContext, useState } from "react";
import { View } from "react-native";
import { canDo } from "../../access";
import { saveErrorKey } from "../../errors";
import { LocaleContext, useT } from "../../i18n";
import type { Session } from "../../session";
import { Avatar, Button, Card, Field, Header, Notice, Page, Section, Segmented, Stat, StatusChip, Toast, Txt, useDialog, useLeaveGuard } from "../../ui";
import { live, studentName, today, type SchoolData } from "./data";
import { ACCENT, classLabel, maskDate, schoolLevels, schoolName } from "./parts";

/** dd/mm/yyyy for a stored date. */
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * A pupil's profile, like the web: details, fees owed and paid, attendance and marks. Which sections a
 * person sees, and whether they may edit, follows Admin > Settings. There is no delete on the phone.
 */
export function Profile({ session, data, studentId, onBack }: { session: Session; data: SchoolData; studentId: string; onBack: () => void }) {
  const t = useT();
  const { locale } = useContext(LocaleContext);
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const s = data.students.find((x) => x.id === studentId && !x.voidedAt);
  const site = data.school.siteId;
  const may = (a: string) => canDo(session.roles, session.perms, a, site);
  const header = <Header title={s ? studentName(s) : t("schools.fb.profile")} subtitle={schoolName(data.school)} onBack={onBack} backLabel={t("schools.mobile.back")} accent={ACCENT} />;
  if (!s) return <Page header={header}><Notice tone="warning">{t("ux.noMatch")}</Notice></Page>;
  if (editing) return <EditPupil session={session} data={data} studentId={studentId} onDone={(saved) => { setEditing(false); if (saved) setToast(t("app.savedOnPhone")); }} />;

  const date = today();
  const LV = schoolLevels(data.school);
  const mine = live(data.enrolments).filter((e) => e.studentId === s.id).sort((a, b) => (a.enrolledOn < b.enrolledOn ? 1 : -1));
  const e = activeOn(mine, date, data.years)[0] ?? mine[0];
  const cls = e ? data.classes.find((c) => c.id === e.classId) : undefined;
  const shifts = new Set(live(data.classes).filter((c) => c.academicYearId === cls?.academicYearId).map((c) => c.shift)).size;
  const fc = (n: number) => formatCdf(n, locale);
  const canEdit = may("student.write");
  const measures = live(data.measurements).filter((m) => m.studentId === s.id).sort((a, b) => (a.measuredOn < b.measuredOn ? 1 : -1));

  // Fees
  const bal = e && cls ? enrolmentBalance(data, e, date) : null;
  const payments = live(data.payments).filter((p) => p.studentId === s.id).sort(newestFirst);

  // Attendance since enrolment: registers taken for the class, and this pupil's absences.
  const until = e?.leftOn && e.leftOn <= date ? e.leftOn : date;
  const inRange = (day: string) => !!e && day >= e.enrolledOn && day <= until && (!e.leftOn || day < e.leftOn);
  const regDays = new Set(live(data.registers).filter((r) => r.classId === e?.classId && inRange(r.date)).map((r) => r.date));
  const absentDays = new Set(live(data.absences).filter((a) => a.studentId === s.id && inRange(a.date)).map((a) => a.date));
  for (const d of absentDays) regDays.add(d);
  const rate = regDays.size ? Math.round(((regDays.size - absentDays.size) / regDays.size) * 100) : null;

  // Marks: percentage per trimester (or semester) and for the year so far.
  const marks = (() => {
    if (!cls) return null;
    const { scheme } = resolveScheme(data.gradingSchemes as never, site, cls.level, usesSemesters(LV, cls.level));
    const { subjects } = resolveSubjects(data.subjects as never, site, cls.level, locale);
    const idx = markIndex(data.marks as never, cls.id);
    const all = periodsOf(scheme);
    const terms = [...new Set(all.map((p) => p.term))].map((term) => {
      const r = classResults({ studentIds: [s.id], subjects, periods: all.filter((p) => p.term === term), marks: idx, scheme }).rows[0]!;
      return { term, percent: r.percent, max: r.max };
    });
    const year = classResults({ studentIds: [s.id], subjects, periods: all, marks: idx, scheme }).rows[0]!;
    return { terms: terms.filter((x) => x.max > 0), year: year.percent, semesters: scheme.terms.length === 2 };
  })();

  const row = (label: string, value: string | null | undefined) => (
    <View style={{ flexDirection: "row", gap: space.sm, paddingVertical: 4 }}>
      <Txt tone="muted" style={{ width: 130 }}>{label}</Txt>
      <Txt style={{ flex: 1 }}>{value || "—"}</Txt>
    </View>
  );

  return (
    <Page header={header} toast={<Toast message={toast} onHide={() => setToast(null)} />}
      footer={canEdit ? <Button icon="pencil" label={t("schools.fb.editDetails")} onPress={() => setEditing(true)} flex={1} /> : undefined}>
      <Card>
        <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
          <Avatar name={studentName(s)} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="heading">{studentName(s)}</Txt>
            <Txt tone="muted">{[s.studentNumber, cls ? classLabel(cls, shifts, t, LV) : null].filter(Boolean).join(" · ")}</Txt>
          </View>
          {s.pending ? <StatusChip label={t("ux.notSynced")} tone="warning" /> : null}
        </View>
      </Card>

      <Section title={t("schools.fb.info")}>
        <Card>
          {row(t("schools.student.sex"), s.sex === "F" ? t("schools.student.female") : t("schools.student.male"))}
          {row(t("schools.student.dateOfBirth"), s.dateOfBirth ? dmy(s.dateOfBirth) : s.birthYearEstimate ? `~${s.birthYearEstimate}` : null)}
          {row(t("schools.student.enrolledOn"), e ? dmy(e.enrolledOn) : null)}
          {row(t("schools.student.permNumber"), s.permNumber)}
          {row(t("schools.student.guardianName"), s.guardianName)}
          {row(t("schools.student.guardianPhone"), s.guardianPhone)}
          {row(t("schools.student.village"), s.village)}
          {row(t("schools.fb.remarks"), s.remarks)}
          {measures[0] ? row(t("schools.fb.growth"), [measures[0].heightCm ? `${measures[0].heightCm} cm` : null, measures[0].weightKg ? `${measures[0].weightKg} kg` : null, `(${dmy(measures[0].measuredOn)})`].filter(Boolean).join(" · ")) : null}
        </Card>
      </Section>

      {may("profile.fees") && bal && (
        <Section title={t("schools.nav.fees")}>
          <Card>
            <View style={{ flexDirection: "row", gap: space.md }}>
              <Stat value={fc(Math.max(bal.balance, 0))} label={t("schools.fb.owed")} tone={bal.overdue > 0 ? "critical" : undefined} />
              <Stat value={fc(bal.paid)} label={t("schools.fb.paidTotal")} />
            </View>
            <Txt variant="label" style={{ marginTop: space.sm }}>{t("schools.fb.lastPayments")}</Txt>
            {payments.length === 0 ? <Txt tone="muted">{t("schools.fb.noPayments")}</Txt> : payments.slice(0, 5).map((p) => (
              <View key={p.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
                <Txt tone="muted">{`${dmy(p.paidOn)} · ${receiptLabel(p)}`}</Txt>
                <Txt weight={700}>{fc(p.amount)}</Txt>
              </View>
            ))}
          </Card>
        </Section>
      )}

      {may("profile.attendance") && e && (
        <Section title={t("schools.fb.attendance")}>
          <Card>
            <View style={{ flexDirection: "row", gap: space.md }}>
              <Stat value={rate === null ? "—" : `${rate} %`} label={t("schools.fb.registers", { n: regDays.size })} tone={rate !== null && rate < 80 ? "warning" : undefined} />
              <Stat value={absentDays.size} label={t("schools.fb.absentDays", { n: absentDays.size })} />
            </View>
          </Card>
        </Section>
      )}

      {may("profile.marks") && marks && (
        <Section title={t("schools.fb.marks")}>
          <Card>
            {marks.terms.length === 0 ? <Txt tone="muted">{t("schools.fb.noMarks")}</Txt> : (
              <>
                {marks.terms.map((x) => (
                  <View key={x.term} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
                    <Txt>{t(marks.semesters ? "schools.fb.semesterN" : "schools.fb.trimesterN", { n: x.term })}</Txt>
                    <Txt weight={700} color={x.percent !== null && x.percent < 50 ? colors.statusCritical : colors.text}>{x.percent === null ? "—" : `${x.percent.toFixed(1)} %`}</Txt>
                  </View>
                ))}
                <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Txt weight={700}>{t("schools.common.total")}</Txt>
                  <Txt weight={700}>{marks.year === null ? "—" : `${marks.year.toFixed(1)} %`}</Txt>
                </View>
              </>
            )}
          </Card>
        </Section>
      )}
    </Page>
  );
}

/** Correcting a pupil's details on the phone (school administrator as enrolments come in), and adding a height/weight line. */
function EditPupil({ session, data, studentId, onDone }: { session: Session; data: SchoolData; studentId: string; onDone: (saved: boolean) => void }) {
  const t = useT();
  const { ask, node: dialog } = useDialog();
  const s = data.students.find((x) => x.id === studentId)!;
  const init = {
    lastName: s.lastName, postName: s.postName, firstName: s.firstName, dateOfBirth: s.dateOfBirth ? `${s.dateOfBirth.slice(8, 10)}${s.dateOfBirth.slice(5, 7)}${s.dateOfBirth.slice(0, 4)}` : "",
    birthYear: s.birthYearEstimate ? String(s.birthYearEstimate) : "", guardianName: s.guardianName, guardianPhone: s.guardianPhone, village: s.village,
    permNumber: s.permNumber ?? "", birthPlace: s.birthPlace ?? "", remarks: s.remarks ?? "", heightCm: "", weightKg: "",
  };
  const [f, setF] = useState(init);
  const [sex, setSex] = useState<Sex>(s.sex);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const dirty = JSON.stringify(f) !== JSON.stringify(init) || sex !== s.sex;
  const dob = maskDate(f.dateOfBirth).iso;
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  const h = num(f.heightCm);
  const w = num(f.weightKg);
  const badH = h !== null && (Number.isNaN(h) || h < 30 || h > 250);
  const badW = w !== null && (Number.isNaN(w) || w < 5 || w > 200);

  const save = async () => {
    if (busy) return;
    if (!f.lastName.trim() || !f.firstName.trim() || badH || badW) return setFailed(t("ux.required"));
    if (f.dateOfBirth && !dob) return setFailed(t("ux.badDate"));
    const next: Record<string, unknown> = {
      lastName: f.lastName.trim(), postName: f.postName.trim(), firstName: f.firstName.trim(), sex,
      dateOfBirth: dob, birthYearEstimate: dob ? null : /^\d{4}$/.test(f.birthYear) ? Number(f.birthYear) : s.birthYearEstimate,
      guardianName: f.guardianName.trim(), guardianPhone: f.guardianPhone.trim(), village: f.village.trim(),
      permNumber: f.permNumber.trim().slice(0, 30), birthPlace: f.birthPlace.trim().slice(0, 80), remarks: f.remarks.trim().slice(0, 500),
    };
    const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => ((s as unknown as Record<string, unknown>)[k] ?? null) !== (v ?? null)));
    setBusy(true);
    setFailed(null);
    try {
      if (Object.keys(changed).length) await session.client.update("school.student", s.id, changed);
      if (h !== null || w !== null) await session.client.create("school.measurement", data.school.siteId, { studentId: s.id, measuredOn: today(), heightCm: h, weightKg: w });
      await session.localSaved();
      void session.syncNow();
      onDone(true);
    } catch (err) {
      setFailed(t(saveErrorKey(err)));
      setBusy(false);
    }
  };

  const back = useLeaveGuard(dirty, () => onDone(false), ask);
  return (
    <Page
      header={<Header title={t("schools.fb.editDetails")} subtitle={studentName(s)} onBack={back} backLabel={t("schools.mobile.back")} accent={ACCENT} />}
      footer={<Button icon="check" label={t("schools.fb.saveDetails")} onPress={() => void save()} disabled={!dirty} busy={busy} flex={1} />}
    >
      {failed && <Notice tone="critical">{failed}</Notice>}
      <Section title={t("ux.pupil")}>
        <Field label={t("schools.student.lastName")} value={f.lastName} onChangeText={set("lastName")} autoCapitalize="characters" error={!f.lastName.trim() ? t("ux.required") : null} />
        <Field label={`${t("schools.student.postName")} (${t("ux.optional")})`} value={f.postName} onChangeText={set("postName")} autoCapitalize="characters" />
        <Field label={t("schools.student.firstName")} value={f.firstName} onChangeText={set("firstName")} autoCapitalize="words" error={!f.firstName.trim() ? t("ux.required") : null} />
        <View style={{ gap: 6 }}>
          <Txt variant="label">{t("schools.student.sex")}</Txt>
          <Segmented<Sex> value={sex} onChange={setSex} options={[{ value: "F", label: t("schools.student.female") }, { value: "M", label: t("schools.student.male") }]} />
        </View>
        <Field label={t("schools.student.dateOfBirth")} value={maskDate(f.dateOfBirth).text} onChangeText={(v) => set("dateOfBirth")(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder={t("ux.datePattern")} maxLength={10}
          error={f.dateOfBirth.length === 8 && !dob ? t("ux.badDate") : null} />
        {!dob && <Field label={t("schools.student.birthYearEstimate")} value={f.birthYear} onChangeText={(v) => set("birthYear")(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={4} />}
      </Section>
      <Section title={t("schools.fb.otherGroup")}>
        <Field label={`${t("schools.student.permNumber")} (${t("ux.optional")})`} value={f.permNumber} onChangeText={set("permNumber")} autoCapitalize="characters" />
        <Field label={`${t("schools.student.birthPlace")} (${t("ux.optional")})`} value={f.birthPlace} onChangeText={set("birthPlace")} autoCapitalize="words" />
        <Field label={`${t("schools.fb.remarks")} (${t("ux.optional")})`} value={f.remarks} onChangeText={set("remarks")} multiline />
      </Section>
      <Section title={t("ux.family")} hint={t("ux.optional")}>
        <Field label={t("schools.student.guardianName")} value={f.guardianName} onChangeText={set("guardianName")} autoCapitalize="words" />
        <Field label={t("schools.student.guardianPhone")} value={f.guardianPhone} onChangeText={set("guardianPhone")} keyboardType="phone-pad" />
        <Field label={t("schools.student.village")} value={f.village} onChangeText={set("village")} autoCapitalize="words" />
      </Section>
      <Section title={t("schools.fb.growth")} hint={t("schools.fb.growthHint")}>
        <View style={{ flexDirection: "row", gap: space.md }}>
          <View style={{ flex: 1 }}><Field label={t("schools.fb.heightCm")} value={f.heightCm} onChangeText={set("heightCm")} keyboardType="decimal-pad" error={badH ? t("schools.fb.badNumber") : null} /></View>
          <View style={{ flex: 1 }}><Field label={t("schools.fb.weightKg")} value={f.weightKg} onChangeText={set("weightKg")} keyboardType="decimal-pad" error={badW ? t("schools.fb.badNumber") : null} /></View>
        </View>
      </Section>
      {dialog}
    </Page>
  );
}
