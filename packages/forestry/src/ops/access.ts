import type { ActionMap, Role } from "@eu/core";

const field: Role[] = ["system_admin", "programme_manager", "stream_lead", "field_officer"];
const lead: Role[] = ["system_admin", "programme_manager", "stream_lead"];

/**
 * Forestry operations live in their own "forestry" stream, so the person logging nursery, field,
 * bamboo and miombo work (a field officer there) needs no role in the bamboo or miombo plot streams.
 */
export const OPS = {
  read: "forestry.ops.read",
  write: "forestry.ops.write",
  void: "forestry.ops.void",
  submit: "forestry.ops.submit",
  signoff: "forestry.ops.signoff",
  setup: "forestry.ops.setup",
} as const;

export const opsActions: ActionMap = {
  [OPS.read]: { stream: "forestry", roles: [...field, "viewer"] },
  [OPS.write]: { stream: "forestry", roles: field },
  [OPS.void]: { stream: "forestry", roles: field },
  [OPS.submit]: { stream: "forestry", roles: field },
  [OPS.signoff]: { stream: "forestry", roles: lead, configurable: true, label: { en: "Sign off the weekly forestry report", fr: "Valider le rapport forestier hebdomadaire" } },
  [OPS.setup]: { stream: "forestry", roles: lead, configurable: true, label: { en: "Edit forestry activities, targets and species", fr: "Modifier les activités, objectifs et essences forestières" } },
};
