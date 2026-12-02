import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { fileURLToPath } from "node:url";
import ws from "ws";
import { ensureReadonlyRole } from "./readonly";

/**
 * Applies pending migrations. Runs during the Vercel build.
 * On Vercel it runs only for production builds: a preview build of an unmerged branch must never
 * apply that branch's migrations to a shared database. Off Vercel (CI, local) it runs whenever
 * DATABASE_URL is set.
 */
async function main() {
  const url = process.env.DATABASE_URL;
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv && vercelEnv !== "production") {
    console.log(`VERCEL_ENV=${vercelEnv}; migrations run only on production builds. Skipping.`);
    return;
  }
  if (!url) {
    console.log("DATABASE_URL not set; skipping migrations.");
    return;
  }
  neonConfig.webSocketConstructor = ws;
  const pool = new Pool({ connectionString: url });
  await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
  console.log("Migrations applied.");
  // Claude's read-only login (SELECT only). Never fails the build: the app works without it.
  const roPassword = process.env.CLAUDE_RO_PASSWORD;
  if (roPassword) {
    try {
      await ensureReadonlyRole(pool, roPassword);
      console.log("Read-only role ensured.");
    } catch (err) {
      console.warn("Could not ensure read-only role:", err instanceof Error ? err.message : err);
    }
  }
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
