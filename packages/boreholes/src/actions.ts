import type { ActionMap } from "@eu/core";

const tech = ["system_admin", "programme_manager", "stream_lead", "field_officer"] as const;
const lead = ["system_admin", "programme_manager", "stream_lead"] as const;

export const boreholeActions = {
  "boreholes.read": { stream: "boreholes", roles: [...tech, "viewer"] },
  "boreholes.write": { stream: "boreholes", roles: [...lead] },
  "boreholes.propose": { stream: "boreholes", roles: [...tech] },
  "boreholes.visit.write": { stream: "boreholes", roles: [...tech] },
  "boreholes.fault.write": { stream: "boreholes", roles: [...tech] },
  "boreholes.population.write": { stream: "boreholes", roles: [...tech] },
  "boreholes.record.void": { stream: "boreholes", roles: [...lead] },
  "boreholes.template.write": { stream: "boreholes", roles: [...lead] },
  "boreholes.settings.write": { stream: "boreholes", roles: ["system_admin", "programme_manager"] },
  /** Which checks count for indicator 1.1.1: system administrators only. */
  "boreholes.criteria.write": { stream: "boreholes", roles: ["system_admin"] },
  /** Edit or delete a logged water flow test on the web: system administrators only. */
  "boreholes.flowtest.fix": { stream: "boreholes", roles: ["system_admin"] },
  /**
   * Open a ticket or task by hand, assign it, set a due date, edit, cancel or reopen it (Roshan,
   * 1 Dec 2026: system administrator and borehole stream lead). Automatic fault tickets and closing
   * a ticket during a visit only need boreholes.fault.write.
   */
  "boreholes.ticket.manage": { stream: "boreholes", roles: ["system_admin", "stream_lead"], configurable: true,
    label: { en: "Boreholes: open fault tickets and add tasks by hand, assign, edit, cancel", fr: "Forages : ouvrir des tickets de panne et ajouter des tâches manuellement, assigner, modifier, annuler" } },
  "boreholes.publish": { stream: "boreholes", roles: ["system_admin", "programme_manager"] },
} satisfies ActionMap;
