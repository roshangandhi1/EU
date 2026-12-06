import { readonlyUrl, runReadonlyQuery, READONLY_ROLE } from "@eu/db/readonly";
import { timingSafeEqual } from "node:crypto";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Read-only SQL for Claude sessions, reached through the Vercel connector (Claude's sandboxes
 * cannot open database ports). GET ?key=<CLAUDE_RO_PASSWORD>&q=<one SELECT>. The query runs as the
 * claude_readonly role (SELECT grants only, read-only sessions) inside a READ ONLY transaction, so
 * nothing can be written even with the key. Without CLAUDE_RO_PASSWORD set the route does not exist.
 */
export async function GET(req: Request) {
  const password = process.env.CLAUDE_RO_PASSWORD;
  const dbUrl = process.env.DATABASE_URL;
  if (!password || !dbUrl) return json({ error: "not_found" }, 404);
  const params = new URL(req.url).searchParams;
  const key = Buffer.from(params.get("key") ?? "");
  const want = Buffer.from(password);
  if (key.length !== want.length || !timingSafeEqual(key, want)) return json({ error: "unauthorized" }, 401);

  const url = readonlyUrl(dbUrl, password);
  if (params.get("info") === "1") {
    const u = new URL(url);
    return json({ role: READONLY_ROLE, host: u.hostname, database: u.pathname.slice(1), params: u.search });
  }
  const q = params.get("q");
  if (!q) return json({ error: "missing_q" }, 400);
  try {
    return json(await runReadonlyQuery(url, q));
  } catch (err) {
    return json({ error: "query_failed", message: err instanceof Error ? err.message : String(err) }, 400);
  }
}
