import { defineEntity } from "../platform";
import * as t from "../db/ops-schema";
import { OPS } from "./access";
import { opsActivitySchema, opsEntrySchema, opsHseSchema, opsSpeciesSchema } from "./validation";

/** Every operations record is scoped to the forestry stream itself (scope_id = "forestry"). */
const streamOnly = async (_ctx: unknown, change: { scopeId: string }) => (change.scopeId === "forestry" ? undefined : "scope_wrong_stream");

export const opsEntities = [
  defineEntity({ name: "forestry.ops_activity", stream: "forestry", table: t.opsActivities, schema: opsActivitySchema, policy: "server_authoritative",
    actions: { read: OPS.read, write: OPS.setup, configure: OPS.setup }, label: { en: "Forestry activity", fr: "Activité forestière" }, validate: streamOnly }),
  defineEntity({ name: "forestry.ops_species", stream: "forestry", table: t.opsSpecies, schema: opsSpeciesSchema, policy: "server_authoritative",
    actions: { read: OPS.read, write: OPS.setup, configure: OPS.setup }, label: { en: "Nursery species", fr: "Essence de pépinière" }, validate: streamOnly }),
  defineEntity({ name: "forestry.ops_entry", stream: "forestry", table: t.opsEntries, schema: opsEntrySchema, policy: "field_merge",
    actions: { read: OPS.read, write: OPS.write, void: OPS.void }, label: { en: "Forestry work entry", fr: "Travail forestier" }, validate: streamOnly }),
  defineEntity({ name: "forestry.ops_hse", stream: "forestry", table: t.opsHse, schema: opsHseSchema, policy: "field_merge",
    actions: { read: OPS.read, write: OPS.write, void: OPS.void }, label: { en: "Chemicals and HSE record", fr: "Produits chimiques et HSE" }, validate: streamOnly }),
];
