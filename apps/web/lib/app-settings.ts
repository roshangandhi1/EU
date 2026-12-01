/**
 * Programme-wide settings (Admin > Settings), stored one JSON value per key in app_settings.
 *
 * "role_permissions" holds which roles hold each configurable action; it is applied to the shared
 * permission registry, so server pages, server actions and phone sync all honour it. Values are
 * cached for a few seconds per server instance, and reloaded at once on the instance that saved.
 */
import type { Role, RoleOverrides } from "@eu/core";
import { ROLES } from "@eu/core";
import { appSettings, auditLog, type Db } from "@eu/db";
import { eq } from "drizzle-orm";
import { db } from "./http";
import { permissions } from "./registry";
import { SEARCH_DEFAULT, SEARCH_FIELDS } from "./schools-settings";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = any;

export const ROLE_PERMISSIONS = "role_permissions";
const TTL_MS = 10_000;

let cache: { at: number; values: Map<string, unknown> } | null = null;
let loading: Promise<Map<string, unknown>> | null = null;

async function readAll(d: Db): Promise<Map<string, unknown>> {
  try {
    const rows = (await (d as AnyDb).select().from(appSettings)) as { key: string; value: unknown }[];
    return new Map(rows.map((r) => [r.key, r.value]));
  } catch {
    // Before the migration has run (or a database blip): fall back to the defaults.
    return new Map();
  }
}

/** Loads the settings (cached) and applies the role overrides to the permission registry. */
export async function loadSettings(force = false): Promise<Map<string, unknown>> {
  if (!process.env.DATABASE_URL) return new Map();
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.values;
  loading ??= readAll(db()).then((values) => {
    cache = { at: Date.now(), values };
    permissions.setOverrides(values.get(ROLE_PERMISSIONS) as RoleOverrides | undefined);
    return values;
  }).finally(() => { loading = null; });
  return loading;
}

/** One setting, or its default when never saved. Objects are merged over the default, so new keys get defaults. */
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const v = (await loadSettings()).get(key);
  if (v === undefined || v === null) return fallback;
  if (typeof fallback === "object" && fallback !== null && !Array.isArray(fallback) && typeof v === "object" && !Array.isArray(v)) return { ...fallback, ...(v as object) } as T;
  return v as T;
}

/** Saves a setting and writes the change to the audit log. */
export async function setSetting(userId: string, key: string, value: unknown): Promise<void> {
  await (db() as AnyDb).transaction(async (tx: AnyDb) => {
    const [old] = (await tx.select().from(appSettings).where(eq(appSettings.key, key))) as { value: unknown }[];
    await tx.insert(appSettings).values({ key, value, updatedBy: userId, updatedAt: new Date() })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
    await tx.insert(auditLog).values({ entity: "platform.setting", recordId: key, scopeId: "platform", op: old ? "update" : "insert", userId, oldValues: old ? { value: old.value } : null, newValues: { value } });
  });
  await loadSettings(true);
}

/** Cleans a role override map from a form or request: known configurable actions and known roles only. */
export function cleanOverrides(input: Record<string, readonly string[]>): RoleOverrides {
  const known = new Set(permissions.configurable().map((c) => c.name));
  const out: Record<string, Role[]> = {};
  for (const [name, roles] of Object.entries(input)) {
    if (!known.has(name)) continue;
    out[name] = ROLES.filter((r) => roles.includes(r));
  }
  return out;
}

/**
 * Settings phones receive (in GET /api/me after each sync), with their defaults. Add a key here
 * when the Android app needs it; everything else stays on the server.
 */
export const PHONE_SETTINGS: Record<string, unknown> = {
  /** "Show password" on sign-in, per app (the phone also reads it before sign-in from /api/public-settings). */
  "auth.show_password": { web: true, mobile: true },
  [SEARCH_FIELDS]: SEARCH_DEFAULT,
};

export async function phoneSettings(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const [k, def] of Object.entries(PHONE_SETTINGS)) out[k] = await getSetting(k, def);
  return out;
}
