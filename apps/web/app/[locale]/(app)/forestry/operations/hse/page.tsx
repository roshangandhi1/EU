/** Forestry operations: chemicals used, challenges, incidents and corrective actions. */
import { HSE_KINDS, HSE_PRIORITIES, HSE_STATUSES } from "@eu/forestry";
import type { HseRow } from "@eu/forestry/server";
import { titled } from "@/lib/meta";
import { todayDrc } from "@/lib/dates";
import { fmtDate, fmtNum } from "@/lib/format";
import { Adder, ConfirmButton, Field, Fields, FormFooter, Notice, Section, SubmitButton, Table } from "@/components/ui";
import { ModalEdit } from "@/components/modal-edit";
import { Denied, loadOpsPage, OpsHeader, T, type SP } from "../shared";
import { deleteHseAction, saveHseAction } from "../actions";
import type { Locale } from "@eu/core/i18n";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("forestry.ops.tab.hse");

const TONE: Record<string, string> = { incident: "bad", corrective_action: "warn", challenge: "info", chemical: "" };

export default async function OpsHsePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: SP }) {
  const p = await loadOpsPage(params, searchParams);
  if ("denied" in p) return <Denied locale={p.denied} />;
  const { locale, data, week, can } = p;
  const L = T(locale);
  const today = todayDrc();
  return (
    <section className="module ops">
      <OpsHeader p={p} tab="hse" />
      <Notice>{L("hse.near_bamboo")}</Notice>
      <Section id="hse" title={L("hse.title")} count={data.hse.length} flush>
        <Table flush rows={data.hse} rowKey={(h) => h.id!} empty={L("hse.empty")} emptyIcon="shield" columns={[
          { key: "d", header: L("col.date"), render: (h) => <span className="nowrap">{fmtDate(h.occurredOn, locale)}</span> },
          { key: "k", header: L("hse.kind_label"), render: (h) => <span className={`pill ${TONE[h.kind] ?? ""}`}>{L(`hse.kind.${h.kind}`)}</span> },
          { key: "i", header: L("hse.item"), render: (h) => <><strong>{h.item}</strong>{h.details && <div className="muted small">{h.details}</div>}</> },
          { key: "q", header: L("col.quantity"), numeric: true, render: (h) => (h.quantity == null ? "—" : `${fmtNum(h.quantity, locale, 2)}${h.unit ? ` ${h.unit}` : ""}`) },
          { key: "w", header: L("col.where"), render: (h) => h.locationText ?? "—" },
          { key: "s", header: L("hse.status_label"), render: (h) => L(`hse.status.${h.status}`) },
          { key: "n", header: L("hse.next_step"), render: (h) => h.nextStep ? <>{h.nextStep}{(h.dueOn || h.priority) && <div className="muted small">{[h.dueOn && `${L("hse.due")} ${fmtDate(h.dueOn, locale)}`, h.priority && L(`hse.priority.${h.priority}`)].filter(Boolean).join(" · ")}</div>}</> : "—" },
          ...(can.write ? [{ key: "act", header: "", shrink: true, render: (h: HseRow) => (
            <span className="row-tools">
              <ModalEdit label={L("entries.edit")} close={L("cancel")}><HseForm locale={locale} week={week} today={today} h={h} /></ModalEdit>
              {can.void && (
                <form action={deleteHseAction}>
                  <input type="hidden" name="locale" value={locale} /><input type="hidden" name="week" value={week} /><input type="hidden" name="tab" value="hse" /><input type="hidden" name="id" value={h.id} />
                  <ConfirmButton label={L("entries.delete")} confirm={L("entries.delete_confirm")} yes={L("entries.delete")} no={L("cancel")} />
                </form>
              )}
            </span>
          ) }] : []),
        ]} />
        {can.write && (
          <Adder label={L("hse.add")} cancel={L("cancel")} resetKey={p.sp.ok}>
            <HseForm locale={locale} week={week} today={today} />
          </Adder>
        )}
      </Section>
    </section>
  );
}

function HseForm({ locale, week, today, h }: { locale: Locale; week: string; today: string; h?: HseRow }) {
  const L = T(locale);
  return (
    <form action={saveHseAction} id={h ? `hse-${h.id}` : "hse-form"}>
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="week" value={week} /><input type="hidden" name="tab" value="hse" />
      {h && <><input type="hidden" name="id" value={h.id} /><input type="hidden" name="versions" value={JSON.stringify(h.fieldVersions)} /></>}
      <Fields>
        <Field label={L("col.date")} span={4}><input type="date" name="occurredOn" required max={today} defaultValue={h?.occurredOn ?? (today < week ? week : today)} /></Field>
        <Field label={L("hse.kind_label")} span={4}>
          <select name="kind" required defaultValue={h?.kind ?? "chemical"}>{HSE_KINDS.map((k) => <option key={k} value={k}>{L(`hse.kind.${k}`)}</option>)}</select>
        </Field>
        <Field label={L("hse.status_label")} span={4}>
          <select name="status" required defaultValue={h?.status ?? "recorded"}>{HSE_STATUSES.map((k) => <option key={k} value={k}>{L(`hse.status.${k}`)}</option>)}</select>
        </Field>
        <Field label={L("hse.item")} span={6}><input name="item" required maxLength={160} defaultValue={h?.item ?? ""} /></Field>
        <Field label={L("col.quantity")} span={3} optional={L("optional")}><input name="quantity" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" defaultValue={h?.quantity ?? ""} /></Field>
        <Field label={L("hse.unit")} span={3} optional={L("optional")}><input name="unit" maxLength={20} placeholder="L, kg" defaultValue={h?.unit ?? ""} /></Field>
        <Field label={L("col.where")} span={6} optional={L("optional")}><input name="locationText" maxLength={120} defaultValue={h?.locationText ?? ""} /></Field>
        <Field label={L("col.mandays")} span={3} optional={L("optional")}><input name="mandays" inputMode="decimal" pattern="[0-9]+([.,][05])?" defaultValue={h?.mandays ?? ""} /></Field>
        <Field label={L("hse.details")} span={12} optional={L("optional")}><textarea name="details" rows={2} maxLength={2000} defaultValue={h?.details ?? ""} /></Field>
        <Field label={L("hse.next_step")} span={6} optional={L("optional")}><input name="nextStep" maxLength={1000} defaultValue={h?.nextStep ?? ""} /></Field>
        <Field label={L("hse.due")} span={3} optional={L("optional")}><input type="date" name="dueOn" defaultValue={h?.dueOn ?? ""} /></Field>
        <Field label={L("hse.priority_label")} span={3} optional={L("optional")}>
          <select name="priority" defaultValue={h?.priority ?? ""}><option value="">—</option>{HSE_PRIORITIES.map((k) => <option key={k} value={k}>{L(`hse.priority.${k}`)}</option>)}</select>
        </Field>
      </Fields>
      <FormFooter><SubmitButton icon="check" pending={L("saving")}>{L("save")}</SubmitButton></FormFooter>
    </form>
  );
}
