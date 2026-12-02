import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";

/**
 * Read-only database login for Claude (Roshan, 2 Dec 2026): lets an assistant read live data
 * without being able to change it. The role can only SELECT, and every session it opens is
 * read-only by default, so even a statement that tries to write fails in Postgres itself.
 */
export const READONLY_ROLE = "claude_readonly";

type Queryable = { query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };

/** Creates or updates the read-only role and its grants. Idempotent; runs after migrations. */
export async function ensureReadonlyRole(db: Queryable, password: string): Promise<void> {
  const role = READONLY_ROLE;
  const exists = await db.query("select 1 from pg_roles where rolname = $1", [role]);
  const verb = exists.rows.length ? "ALTER" : "CREATE";
  const { rows } = await db.query(
    `select format('${verb} ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', $1::text, $2::text) as stmt`,
    [role, password],
  );
  await db.query(String(rows[0]!.stmt));
  await db.query(`ALTER ROLE ${role} SET default_transaction_read_only = on`);
  await db.query(`ALTER ROLE ${role} SET statement_timeout = '30s'`);
  const { rows: dbRows } = await db.query("select current_database() as d");
  await db.query(`GRANT CONNECT ON DATABASE "${String(dbRows[0]!.d).replace(/"/g, '""')}" TO ${role}`);
  await db.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
  await db.query(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${role}`);
  // Tables added by later migrations (created by the same owner role) become readable too.
  await db.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ${role}`);
}

/** The app's connection string with the read-only role's credentials swapped in. */
export function readonlyUrl(databaseUrl: string, password: string): string {
  const u = new URL(databaseUrl);
  u.username = READONLY_ROLE;
  u.password = password;
  return u.toString();
}

export type ReadonlyResult = { fields: string[]; rowCount: number; truncated: boolean; rows: Record<string, unknown>[] };

/** Runs one query as the read-only role, inside a READ ONLY transaction that is always rolled back. */
export async function runReadonlyQuery(url: string, sql: string, maxRows = 10000): Promise<ReadonlyResult> {
  neonConfig.webSocketConstructor = ws;
  const pool = new Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const res = await client.query(sql);
    const last = Array.isArray(res) ? res[res.length - 1] : res;
    const rows = (last.rows ?? []) as Record<string, unknown>[];
    return {
      fields: (last.fields ?? []).map((f: { name: string }) => f.name),
      rowCount: rows.length,
      truncated: rows.length > maxRows,
      rows: rows.slice(0, maxRows),
    };
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
    await pool.end();
  }
}
