/**
 * Forestry operations log: the daily work behind the weekly forestry report (nursery, construction,
 * field and commercial planting, bamboo and miombo upkeep, chemicals and HSE).
 *
 * All records belong to the "forestry" stream and are scoped to the stream itself
 * (scope_id = 'forestry'), so whoever holds a forestry role receives all of them. A plot-level entry
 * names its plot in plot_site_id instead of being scoped to it, because one assistant manager logs
 * work across bamboo, miombo and the nursery.
 */
import { boolean, date, doublePrecision, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { syncColumns } from "../platform";
import type { OpsWeekSnapshot } from "../ops/report";

/** Activity catalogue: what can be logged, its unit, report section and targets. Server-authoritative. */
export const opsActivities = pgTable("forestry_ops_activities", {
  ...syncColumns(),
  key: text("key").notNull(),
  nameEn: text("name_en").notNull(),
  nameFr: text("name_fr").notNull(),
  section: text("section").notNull(), // nursery | construction | field | bamboo | miombo | general
  unit: text("unit").notNull(), // ha | pots | seeds | seedlings | m2 | m | posts | holes | none
  location: text("location").notNull(), // none | nursery | plot | text
  plotStream: text("plot_stream"), // bamboo | miombo, when location = plot
  needsSpecies: boolean("needs_species").notNull().default(false),
  asksMethod: boolean("asks_method").notNull().default(false),
  isWeeding: boolean("is_weeding").notNull().default(false),
  weeklyTarget: doublePrecision("weekly_target"),
  targetBasis: text("target_basis"),
  mdPerHaTarget: doublePrecision("md_per_ha_target"),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
}, (t) => [index("forestry_ops_activities_key_idx").on(t.key)]);

/** Nursery species with the opening count carried over from the paper or Excel tracker. Server-authoritative. */
export const opsSpecies = pgTable("forestry_ops_species", {
  ...syncColumns(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  speciesGroup: text("species_group").notNull(), // indigenous | commercial | eucalyptus | other
  baseline: integer("baseline").notNull().default(0),
  baselineAsOf: date("baseline_as_of"),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
}, (t) => [index("forestry_ops_species_key_idx").on(t.key)]);

/** One line of work: an activity on a day at a place. Field-merge, so a missing area can be added later. */
export const opsEntries = pgTable("forestry_ops_entries", {
  ...syncColumns(),
  workDate: date("work_date").notNull(),
  activityKey: text("activity_key").notNull(),
  plotSiteId: text("plot_site_id"),
  locationText: text("location_text"),
  speciesKey: text("species_key"),
  quantity: doublePrecision("quantity"),
  workers: integer("workers"),
  mandays: doublePrecision("mandays"),
  method: text("method"), // mechanical | chemical
  note: text("note"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
}, (t) => [index("forestry_ops_entries_date_idx").on(t.workDate)]);

/** Chemical use, challenges, incidents and corrective actions. Field-merge, so status can move to Closed. */
export const opsHse = pgTable("forestry_ops_hse", {
  ...syncColumns(),
  occurredOn: date("occurred_on").notNull(),
  kind: text("kind").notNull(), // chemical | challenge | incident | corrective_action
  item: text("item").notNull(),
  quantity: doublePrecision("quantity"),
  unit: text("unit"),
  mandays: doublePrecision("mandays"),
  locationText: text("location_text"),
  status: text("status").notNull(), // recorded | open | in_progress | closed | clinic_visit
  details: text("details"),
  nextStep: text("next_step"),
  dueOn: date("due_on"),
  priority: text("priority"), // immediate | high | normal | low
}, (t) => [index("forestry_ops_hse_date_idx").on(t.occurredOn)]);

/** A reporting week (Monday to Sunday): narrative, submit and sign-off. Web only, audited. */
export const opsWeeks = pgTable("forestry_ops_weeks", {
  weekStart: date("week_start").primaryKey(),
  status: text("status").notNull().default("draft"), // draft | submitted | signed_off
  narrative: jsonb("narrative").$type<Record<string, string>>().notNull().default({}),
  submittedBy: text("submitted_by"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  signedOffBy: text("signed_off_by"),
  signedOffAt: timestamp("signed_off_at", { withTimezone: true }),
  snapshot: jsonb("snapshot").$type<OpsWeekSnapshot>(),
  updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
