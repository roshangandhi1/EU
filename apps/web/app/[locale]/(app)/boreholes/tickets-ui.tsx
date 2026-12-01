/** Ticket and task pieces shared by the borehole page and the all-tickets page (server components). */
import Link from "next/link";
import type { Locale } from "@eu/core/i18n";
import type { TicketTypeDef } from "@eu/boreholes";
import type { TicketRow } from "@/lib/borehole-tickets";
import { fmtDate, tn } from "@/lib/format";
import { ModalEdit } from "@/components/modal-edit";
import { Chip, ChoiceGroup, ConfirmButton, Field, Fields, FormFooter, SubmitButton, Table } from "@/components/ui";
import { closeTicketAction, openTicketAction, reopenTicketAction, saveTicketAction } from "./ticket-actions";

type B = (k: string, v?: Record<string, string | number>) => string;
export interface TicketUi {
  locale: Locale;
  b: B;
  f: (k: string) => string;
  today: string;
  types: TicketTypeDef[];
  people: { id: string; name: string }[];
  /** Where the forms return to, e.g. /fr/boreholes/<id> */
  back: string;
  canManage: boolean;
  canClose: boolean;
}

const SEVERITIES = ["no_water", "reduced", "minor"] as const;
const typeLabel = (ui: TicketUi, key: string | null) => {
  if (!key) return null;
  const tp = ui.types.find((x) => x.key === key);
  return tp ? tp.label[ui.locale] || tp.label.en : key;
};

function Hidden({ ui, siteId, id }: { ui: TicketUi; siteId: string; id?: string }) {
  return (
    <>
      <input type="hidden" name="locale" value={ui.locale} />
      <input type="hidden" name="siteId" value={siteId} />
      <input type="hidden" name="back" value={ui.back} />
      {id && <input type="hidden" name="ticketId" value={id} />}
    </>
  );
}

/** Type, description, severity (faults), assignee and due date. */
function TicketFields({ ui, kind, v, k }: { ui: TicketUi; kind: "fault" | "task"; v?: TicketRow; k: string }) {
  const { b, f } = ui;
  const types = ui.types.filter((x) => x.active || x.key === v?.typeKey);
  const people = v?.assigneeId && !ui.people.some((p) => p.id === v.assigneeId) ? [...ui.people, { id: v.assigneeId, name: v.assignee ?? "—" }] : ui.people;
  return (
    <Fields>
      <Field span={6} label={b("tk.type")}>
        <select name="typeKey" required defaultValue={v?.typeKey ?? (kind === "fault" ? "repair" : "")}>
          {!v?.typeKey && kind === "task" && <option value="" disabled>—</option>}
          {types.map((x) => <option key={x.key} value={x.key}>{x.label[ui.locale] || x.label.en}</option>)}
        </select>
      </Field>
      <Field span={6} label={b("tk.assignee")} optional={f("optional")}>
        <select name="assigneeId" defaultValue={v?.assigneeId ?? ""}>
          <option value="">{b("tk.unassigned")}</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field span={12} label={b("tk.description")} hint={b(kind === "fault" ? "tk.description_hint_fault" : "tk.description_hint_task")}>
        <textarea name="description" required rows={3} maxLength={2000} defaultValue={v?.description ?? ""} />
      </Field>
      {kind === "fault" && (
        <ChoiceGroup legend={b("tk.severity")} span={8}>
          {SEVERITIES.map((s) => <Chip key={s} type="radio" name="severity" value={s} required defaultChecked={(v?.severity ?? "reduced") === s} label={b(`m.sev.${s}`)} id={`${k}-sev-${s}`} />)}
        </ChoiceGroup>
      )}
      <Field span={4} label={b("tk.due")} optional={f("optional")}>
        <input type="date" name="dueOn" defaultValue={v?.dueOn ?? ""} />
      </Field>
    </Fields>
  );
}

/** The "Open fault ticket" and "Add task" buttons, each opening its form in a dialog. */
export function TicketButtons({ ui, siteId }: { ui: TicketUi; siteId: string }) {
  if (!ui.canManage) return null;
  return (
    <span className="row-tools" style={{ gap: 8, flexWrap: "wrap" }}>
      {(["fault", "task"] as const).map((kind) => (
        <ModalEdit key={kind} label={ui.b(kind === "fault" ? "tk.open_fault" : "tk.add_task")} text={ui.b(kind === "fault" ? "tk.open_fault" : "tk.add_task")}
          icon={kind === "fault" ? "alert" : "plus"} className={kind === "fault" ? "btn secondary" : "btn"} close={ui.f("close")}>
          <form action={openTicketAction}>
            <Hidden ui={ui} siteId={siteId} />
            <input type="hidden" name="kind" value={kind} />
            <TicketFields ui={ui} kind={kind} k={`new-${kind}-${siteId}`} />
            <FormFooter><SubmitButton icon="check" pending={ui.f("saving")}>{ui.b(kind === "fault" ? "tk.save_fault" : "tk.save_task")}</SubmitButton></FormFooter>
          </form>
        </ModalEdit>
      ))}
    </span>
  );
}

function RowTools({ ui, r }: { ui: TicketUi; r: TicketRow }) {
  const open = r.status === "open" || r.status === "overdue";
  const { b, f } = ui;
  return (
    <span className="row-tools">
      {open && ui.canManage && (
        <ModalEdit label={`${b("tk.edit")} · ${r.description.slice(0, 40)}`} close={f("close")}>
          <form action={saveTicketAction}>
            <Hidden ui={ui} siteId={r.siteId} id={r.id} />
            <input type="hidden" name="kind" value={r.kind} />
            <TicketFields ui={ui} kind={r.kind} v={r} k={r.id} />
            <FormFooter><SubmitButton icon="check" pending={f("saving")}>{b("tk.save")}</SubmitButton></FormFooter>
          </form>
        </ModalEdit>
      )}
      {open && ui.canClose && (
        <ModalEdit label={b("tk.close_title")} text={b("tk.close")} icon="check" className="btn secondary sm" close={f("close")}>
          <form action={closeTicketAction}>
            <Hidden ui={ui} siteId={r.siteId} id={r.id} />
            <p className="muted" style={{ marginTop: 0 }}><strong>{r.boreholeCode}</strong> · {r.description}</p>
            <Fields>
              <ChoiceGroup legend={b("tk.close_outcome")} span={12}>
                <Chip type="radio" name="outcome" value="done" required defaultChecked label={b("tk.close_done")} id={`${r.id}-done`} />
                {ui.canManage && <Chip type="radio" name="outcome" value="cancelled" label={b("tk.close_cancel")} id={`${r.id}-cancel`} />}
              </ChoiceGroup>
              <Field span={12} label={b("tk.close_note")} optional={f("optional")} hint={b("tk.close_note_hint")}><textarea name="note" rows={2} maxLength={2000} /></Field>
            </Fields>
            <FormFooter><SubmitButton icon="check" pending={f("saving")}>{b("tk.close_save")}</SubmitButton></FormFooter>
          </form>
        </ModalEdit>
      )}
      {!open && ui.canManage && (
        <form action={reopenTicketAction}>
          <Hidden ui={ui} siteId={r.siteId} id={r.id} />
          <ConfirmButton label={b("tk.reopen")} text={b("tk.reopen")} icon="undo" variant="secondary" confirm={b("tk.reopen_confirm")} yes={b("tk.reopen")} no={f("keep")} />
        </form>
      )}
    </span>
  );
}

const STATUS_PILL = { open: "pill info", overdue: "pill bad", done: "pill good", cancelled: "pill" } as const;
const SEV_PILL = { no_water: "pill bad", reduced: "pill warn", minor: "pill" } as const;

/** The ticket table. `withBorehole` adds a column linking to each borehole (all-tickets page). */
export function TicketTable({ ui, rows, withBorehole, empty }: { ui: TicketUi; rows: TicketRow[]; withBorehole?: boolean; empty: string }) {
  const { b, locale } = ui;
  const date = (s: string | null) => fmtDate(s, locale);
  const daysLate = (due: string) => Math.round((Date.parse(ui.today) - Date.parse(due)) / 86_400_000);
  return (
    <Table
      flush
      rows={rows}
      rowKey={(r) => r.id}
      empty={empty}
      emptyIcon="check"
      columns={[
        { key: "what", header: b("tk.item"), render: (r) => (
          <>
            {withBorehole && <div style={{ marginBottom: 4 }}><Link href={`/${locale}/boreholes/${r.siteId}#tickets`}><strong>{r.boreholeCode}</strong></Link></div>}
            <span className={r.kind === "fault" ? "pill warn" : "pill info"} style={{ marginRight: 6 }}>{b(`tk.kind.${r.kind}`)}</span>
            <strong>{r.description}</strong>
            <div className="muted small">
              {[typeLabel(ui, r.typeKey), r.source === "manual" ? b("tk.source.manual", { name: r.openedBy }) : b(`tk.source.${r.source}`)].filter(Boolean).join(" · ")}
            </div>
          </>
        ) },
        { key: "sev", header: b("tk.severity"), render: (r) => (r.severity ? <span className={SEV_PILL[r.severity]}>{b(`m.sev.${r.severity}`)}</span> : <span className="muted">—</span>) },
        { key: "who", header: b("tk.assignee"), render: (r) => r.assignee ?? <span className="muted">{b("tk.unassigned")}</span> },
        { key: "opened", header: b("tk.opened"), render: (r) => <span className="nowrap">{date(r.openedOn)}</span> },
        { key: "due", header: b("tk.due"), render: (r) => (r.dueOn ? <span className="nowrap">{date(r.dueOn)}{r.status === "overdue" && <span className="sub small" style={{ display: "block", color: "var(--danger, #8e1d16)" }}>{tn(locale, "boreholes.tk.days_late", daysLate(r.dueOn))}</span>}</span> : <span className="muted">—</span>) },
        { key: "status", header: b("tk.status_label"), render: (r) => (
          <>
            <span className={STATUS_PILL[r.status]}>{b(`tk.status.${r.status}`)}</span>
            {r.closedOn && <div className="muted small">{r.closedInVisit && !r.closedNote ? b("tk.closed_in_visit") : r.closedNote}{` · ${date(r.closedOn)}${r.closedBy && r.closedBy !== "—" ? ` · ${r.closedBy}` : ""}`}</div>}
          </>
        ) },
        ...(ui.canManage || ui.canClose ? [{ key: "act", header: "", render: (r: TicketRow) => <RowTools ui={ui} r={r} /> }] : []),
      ]}
    />
  );
}

export const ticketMessages = (b: B, sp: { ok?: string; error?: string }) => ({
  ok: sp.ok && ["opened", "task", "updated", "closed", "reopened"].includes(sp.ok) ? b(`tk.ok.${sp.ok}`) : null,
  error: sp.error === "tk_invalid" ? b("tk.invalid") : sp.error === "tk_forbidden" || sp.error === "forbidden_field" ? b("tk.forbidden") : sp.error === "severity_required" ? b("err.severity_required") : null,
});

