/** Plain shapes for the forestry operations log, shared by server, web and phone (no Drizzle). */
export const OPS_SECTIONS = ["nursery", "construction", "field", "bamboo", "miombo", "general"] as const;
export type OpsSection = (typeof OPS_SECTIONS)[number];

export const OPS_UNITS = ["ha", "pots", "seeds", "seedlings", "m2", "m", "posts", "holes", "none"] as const;
export type OpsUnit = (typeof OPS_UNITS)[number];

export const OPS_LOCATIONS = ["none", "nursery", "plot", "text"] as const;
export type OpsLocation = (typeof OPS_LOCATIONS)[number];

export const SPECIES_GROUPS = ["indigenous", "commercial", "eucalyptus", "other"] as const;
export type SpeciesGroup = (typeof SPECIES_GROUPS)[number];

export const HSE_KINDS = ["chemical", "challenge", "incident", "corrective_action"] as const;
export type HseKind = (typeof HSE_KINDS)[number];
export const HSE_STATUSES = ["recorded", "open", "in_progress", "closed", "clinic_visit"] as const;
export type HseStatus = (typeof HSE_STATUSES)[number];
export const HSE_PRIORITIES = ["immediate", "high", "normal", "low"] as const;

export const NARRATIVE_KEYS = ["highlights", "challenges", "logistics", "priorities", "other"] as const;
export type NarrativeKey = (typeof NARRATIVE_KEYS)[number];

export interface OpsActivity {
  key: string;
  nameEn: string;
  nameFr: string;
  section: OpsSection;
  unit: OpsUnit;
  location: OpsLocation;
  plotStream?: "bamboo" | "miombo" | null;
  needsSpecies: boolean;
  asksMethod: boolean;
  isWeeding: boolean;
  weeklyTarget: number | null;
  targetBasis: string | null;
  mdPerHaTarget: number | null;
  sortOrder: number;
  active: boolean;
}

export interface OpsSpecies {
  key: string;
  name: string;
  speciesGroup: SpeciesGroup;
  baseline: number;
  baselineAsOf: string | null;
  sortOrder: number;
  active: boolean;
}

export interface OpsEntry {
  id: string;
  workDate: string;
  activityKey: string;
  plotSiteId?: string | null;
  locationText?: string | null;
  speciesKey?: string | null;
  quantity?: number | null;
  workers?: number | null;
  mandays?: number | null;
  method?: "mechanical" | "chemical" | null;
  note?: string | null;
}

export interface OpsHse {
  id: string;
  occurredOn: string;
  kind: HseKind;
  item: string;
  quantity?: number | null;
  unit?: string | null;
  mandays?: number | null;
  locationText?: string | null;
  status: HseStatus;
  details?: string | null;
  nextStep?: string | null;
  dueOn?: string | null;
  priority?: string | null;
}
