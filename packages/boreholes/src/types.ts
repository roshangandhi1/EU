export type Frequency =
  | { kind: "each_visit" }
  | { kind: "every_n_days"; n: number }
  | { kind: "every_n_months"; n: number; day: number } // day 1-28
  | { kind: "yearly"; month: number; day: number };

export type AppliesTo = { all: true } | { pumpRatingsKw?: number[]; villages?: string[]; siteIds?: string[] };

export type ProofSpec =
  | { kind: "tick" }
  | { kind: "reading"; unit: string; min?: number; max?: number }
  | { kind: "photo" };

export interface TaskResult {
  taskKey: string;
  done: boolean;
  pass?: boolean; // tick: done implies pass unless marked failed
  value?: number; // reading
  photoFileId?: string;
  note?: string;
}

/** The proposed written "operational" checklist (scope doc), recorded on a visit. */
export interface OperationalCheck {
  pumpDelivers: boolean;
  flowLpm: number | null;
  /** null = not applicable: the borehole has no taps (e.g. a grazing cluster). */
  tankFillsTapsOk: boolean | null;
}

export interface MaintenanceTaskDef {
  key: string; // stable across versions so history lines up
  label: { en: string; fr: string };
  frequency: Frequency;
  assignee?: string; // team or technician user id
  appliesTo: AppliesTo;
  proof: ProofSpec;
  /** A failed result opens a fault. */
  failOpensFault: boolean;
}

/** A ticket is a fault (something broken) or a task (work to do). Both live in borehole_faults. */
export type TicketKind = "fault" | "task";
export type TicketSeverity = "no_water" | "reduced" | "minor";
/** Where a ticket came from: a failed check on a visit, a web flow test, or opened by hand. */
export type TicketSource = "visit" | "flow_test" | "manual";
export type TicketOutcome = "done" | "cancelled";

/** One entry of the configurable task type list (borehole settings). Retired types stay for history. */
export interface TicketTypeDef {
  key: string;
  label: { en: string; fr: string };
  active: boolean;
}
