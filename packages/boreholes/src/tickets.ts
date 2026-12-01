/**
 * Tickets (faults and tasks) shared by the web and the phone. Pure: no server code, so Metro can
 * bundle it.
 */
import { DEFAULT_TICKET_TYPES } from "./defaults";
import { failedResults } from "./maintenance";
import type { MaintenanceTaskDef, OperationalCheck, TaskResult, TicketSeverity, TicketTypeDef } from "./types";

/** Task keys used for tickets opened by the operational check (not checklist tasks). */
export const OP_PUMP = "op_pump";
export const OP_TAPS = "op_taps";

/** The task type list in force: the saved one, else the defaults. */
export function ticketTypesFrom(saved: TicketTypeDef[] | null | undefined): TicketTypeDef[] {
  return saved && saved.length ? saved : DEFAULT_TICKET_TYPES;
}

export interface AutoTicket {
  taskKey: string;
  description: string;
  severity: TicketSeverity;
  typeKey: string;
}

/**
 * The fault tickets a visit or flow test opens automatically:
 * - each failed checklist task whose template says a failure opens a fault;
 * - "No" to "the pump delivers water" (always "no water");
 * - "No" to "the tank fills and taps work" (not asked at boreholes without taps).
 * A problem that already has an open ticket at this borehole (same task key) does not open another.
 */
export function autoTickets(input: {
  tasks: MaintenanceTaskDef[];
  results: TaskResult[];
  operational: OperationalCheck | null | undefined;
  hasTaps: boolean;
  /** Task keys of tickets already open at this borehole. */
  openTaskKeys: Iterable<string | null | undefined>;
  /** Severity chosen by the technician for failed checklist tasks. */
  severity: TicketSeverity;
  /** Label of a checklist task, in the user's language. */
  taskLabel: (task: MaintenanceTaskDef) => string;
  /** Descriptions for the operational check, in the user's language. */
  opText: { pump: string; taps: string };
}): AutoTicket[] {
  const open = new Set([...input.openTaskKeys].filter(Boolean));
  const out: AutoTicket[] = [];
  const add = (t: AutoTicket) => {
    if (open.has(t.taskKey)) return;
    open.add(t.taskKey);
    out.push(t);
  };
  const op = input.operational;
  if (op && op.pumpDelivers === false) add({ taskKey: OP_PUMP, description: input.opText.pump, severity: "no_water", typeKey: "repair" });
  if (op && input.hasTaps && op.tankFillsTapsOk === false) add({ taskKey: OP_TAPS, description: input.opText.taps, severity: input.severity, typeKey: "repair" });
  for (const r of failedResults(input.tasks, input.results)) {
    const task = input.tasks.find((x) => x.key === r.taskKey)!;
    add({
      taskKey: r.taskKey,
      description: [input.taskLabel(task), r.value !== undefined ? String(r.value) : null, r.note].filter(Boolean).join(" · "),
      severity: input.severity,
      typeKey: "repair",
    });
  }
  return out;
}

export type TicketStatus = "open" | "overdue" | "done" | "cancelled";

/** Open, overdue (open and past its due date), done or cancelled. */
export function ticketStatus(t: { closedOn?: string | null; closedOutcome?: string | null; dueOn?: string | null }, today: string): TicketStatus {
  if (t.closedOn) return t.closedOutcome === "cancelled" ? "cancelled" : "done";
  return t.dueOn && t.dueOn < today ? "overdue" : "open";
}
