/** Zod schemas for the forestry operations log (phone, sync API and web forms). */
import { z } from "zod";
import { HSE_KINDS, HSE_PRIORITIES, HSE_STATUSES, OPS_LOCATIONS, OPS_SECTIONS, OPS_UNITS, SPECIES_GROUPS } from "./types";

const isoDate = z.iso.date();
const key = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/);
const text = (max: number) => z.string().trim().max(max).nullable().optional();
const qty = z.number().min(0).max(10_000_000);

export const opsActivitySchema = z.object({
  key,
  nameEn: z.string().trim().min(1).max(80),
  nameFr: z.string().trim().min(1).max(80),
  section: z.enum(OPS_SECTIONS),
  unit: z.enum(OPS_UNITS),
  location: z.enum(OPS_LOCATIONS),
  plotStream: z.enum(["bamboo", "miombo"]).nullable().optional(),
  needsSpecies: z.boolean().default(false),
  asksMethod: z.boolean().default(false),
  isWeeding: z.boolean().default(false),
  weeklyTarget: qty.nullable().optional(),
  targetBasis: text(120),
  mdPerHaTarget: z.number().min(0).max(1000).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
  active: z.boolean().default(true),
});

export const opsSpeciesSchema = z.object({
  key,
  name: z.string().trim().min(1).max(80),
  speciesGroup: z.enum(SPECIES_GROUPS),
  baseline: z.number().int().min(0).max(100_000_000).default(0),
  baselineAsOf: isoDate.nullable().optional(),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
  active: z.boolean().default(true),
});

export const opsEntrySchema = z.object({
  workDate: isoDate,
  activityKey: key,
  plotSiteId: z.string().min(1).max(64).nullable().optional(),
  locationText: text(120),
  speciesKey: key.nullable().optional(),
  quantity: qty.nullable().optional(),
  workers: z.number().int().min(0).max(10_000).nullable().optional(),
  mandays: z.number().min(0).max(10_000).nullable().optional(),
  method: z.enum(["mechanical", "chemical"]).nullable().optional(),
  note: text(1000),
  photos: z.array(z.uuid()).max(10).default([]),
});

export const opsHseSchema = z.object({
  occurredOn: isoDate,
  kind: z.enum(HSE_KINDS),
  item: z.string().trim().min(1).max(160),
  quantity: qty.nullable().optional(),
  unit: text(20),
  mandays: z.number().min(0).max(10_000).nullable().optional(),
  locationText: text(120),
  status: z.enum(HSE_STATUSES),
  details: text(2000),
  nextStep: text(1000),
  dueOn: isoDate.nullable().optional(),
  priority: z.enum(HSE_PRIORITIES).nullable().optional(),
});
