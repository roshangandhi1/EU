import { devices } from "@eu/db";
import { pushRequestSchema } from "@eu/sync";
import { handlePush } from "@eu/sync/server";
import { clockSkewMs } from "@eu/core";
import { eq } from "drizzle-orm";
import { authenticate, db, json, readJson } from "@/lib/http";
import { entities, permissions } from "@/lib/registry";

export const maxDuration = 60;

export async function POST(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return auth.res;
  const parsed = pushRequestSchema.safeParse(await readJson(req));
  if (!parsed.success) return json({ error: "invalid_request" }, 400);
  const { principal } = auth;
  const deviceId = principal.deviceId ?? `web:${principal.user.id}`;
  // Marks typed on a phone also need "Enter marks on the phone" (Admin > Settings); the web grid does not.
  const phone = principal.kind === "device";
  const offPhone = (m: (typeof parsed.data.mutations)[number]) =>
    phone && m.entity === "school.mark" && !permissions.can(principal.user, "marks.mobile", { stream: "schools", siteId: m.scopeId ?? null });
  const refused = parsed.data.mutations.filter(offPhone);
  const res = await handlePush({ db: db(), user: principal.user, deviceId, permissions, entities }, { ...parsed.data, mutations: parsed.data.mutations.filter((m) => !offPhone(m)) });
  if (refused.length) res.results.push(...refused.map((m) => ({ mutationId: m.mutationId, status: "rejected" as const, reason: "forbidden" })));
  if (principal.deviceId) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db() as any)
      .update(devices)
      .set({ lastSeenAt: new Date(), lastSkewMs: clockSkewMs(new Date(), new Date(parsed.data.deviceNow)) })
      .where(eq(devices.id, principal.deviceId));
  }
  return json(res);
}
