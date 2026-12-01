"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isLocale } from "@eu/core/i18n";
import { closeTicket, editTicket, openTicket, reopenTicket, type TicketInput } from "@eu/boreholes/server";
import { faults } from "@eu/boreholes/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/http";
import { entities, permissions } from "@/lib/registry";
import { currentPrincipal } from "@/lib/session";
import { isIsoDate, todayDrc } from "@/lib/dates";
import { loadTicketTypes } from "@/lib/borehole-tickets";

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};

async function ctxFor(fd: FormData) {
  const locale = str(fd, "locale");
  if (!isLocale(locale)) redirect("/fr");
  const siteId = str(fd, "siteId");
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  // Only return to a borehole page of this app.
  const raw = str(fd, "back");
  const path = raw.startsWith(`/${locale}/boreholes`) && !raw.includes("//") ? raw.split("?")[0]!.split("#")[0]! : `/${locale}/boreholes/${encodeURIComponent(siteId)}`;
  const back = (q: Record<string, string>): never => redirect(`${path}?${new URLSearchParams(q)}#tickets`);
  const ctx = { db: db(), user: me.user, deviceId: me.deviceId ?? `web:${me.user.id}`, permissions, entities };
  return { siteId, me, path, back, ctx };
}

/** Reads and checks the ticket form. */
async function ticketInput(fd: FormData, kind: "fault" | "task"): Promise<TicketInput | null> {
  const typeKey = str(fd, "typeKey");
  const description = str(fd, "description");
  const severity = str(fd, "severity");
  const dueOn = str(fd, "dueOn");
  const assigneeId = str(fd, "assigneeId");
  const types = await loadTicketTypes();
  if (!types.some((x) => x.key === typeKey) || !description || description.length > 2000) return null;
  if (kind === "fault" && !["no_water", "reduced", "minor"].includes(severity)) return null;
  if (dueOn && !isIsoDate(dueOn)) return null;
  if (assigneeId && !/^[0-9a-f-]{36}$/i.test(assigneeId)) return null;
  return { kind, typeKey, description, severity: kind === "fault" ? (severity as TicketInput["severity"]) : null, assigneeId: assigneeId || null, dueOn: dueOn || null };
}

const kindOf = (fd: FormData) => (str(fd, "kind") === "task" ? "task" : "fault");

/** Open a fault ticket or add a task (boreholes.ticket.manage). */
export async function openTicketAction(fd: FormData) {
  const { siteId, me, path, back, ctx } = await ctxFor(fd);
  if (!permissions.can(me.user, "boreholes.ticket.manage", { stream: "boreholes", siteId })) back({ error: "tk_forbidden" });
  const kind = kindOf(fd);
  const input = await ticketInput(fd, kind);
  if (!input) back({ error: "tk_invalid" });
  const r = await openTicket(ctx, siteId, input!, todayDrc());
  revalidatePath(path);
  revalidatePath(path.replace(/\/boreholes\/.*/, "/boreholes"), "layout");
  if (r.ok) back({ ok: kind === "task" ? "task" : "opened" });
  back({ error: r.ok ? "" : r.reason });
}

async function kindOfTicket(siteId: string, id: string): Promise<"fault" | "task" | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [row] = await (db() as any).select({ kind: faults.kind }).from(faults).where(and(eq(faults.id, id), eq(faults.scopeId, siteId), isNull(faults.voidedAt)));
  return row ? (row.kind === "task" ? "task" : "fault") : null;
}

/** Edit a ticket's type, description, severity, assignee or due date (boreholes.ticket.manage). */
export async function saveTicketAction(fd: FormData) {
  const { siteId, me, path, back, ctx } = await ctxFor(fd);
  if (!permissions.can(me.user, "boreholes.ticket.manage", { stream: "boreholes", siteId })) back({ error: "tk_forbidden" });
  const id = str(fd, "ticketId");
  const kind = await kindOfTicket(siteId, id);
  if (!kind) back({ error: "not_found" });
  const input = await ticketInput(fd, kind!);
  if (!input) back({ error: "tk_invalid" });
  const r = await editTicket(ctx, siteId, id, input!, kind!);
  revalidatePath(path);
  if (r.ok) back({ ok: "updated" });
  back({ error: r.ok ? "" : r.reason });
}

/** Close a ticket as done (anyone who can record visits) or cancelled (boreholes.ticket.manage). */
export async function closeTicketAction(fd: FormData) {
  const { siteId, me, path, back, ctx } = await ctxFor(fd);
  const outcome = str(fd, "outcome") === "cancelled" ? "cancelled" : "done";
  const action = outcome === "cancelled" ? "boreholes.ticket.manage" : "boreholes.fault.write";
  if (!permissions.can(me.user, action, { stream: "boreholes", siteId })) back({ error: "tk_forbidden" });
  const r = await closeTicket(ctx, siteId, str(fd, "ticketId"), outcome, str(fd, "note").slice(0, 2000) || null, todayDrc());
  revalidatePath(path);
  revalidatePath(path.replace(/\/boreholes\/.*/, "/boreholes"), "layout");
  if (r.ok) back({ ok: "closed" });
  back({ error: r.ok ? "" : r.reason });
}

/** Reopen a closed ticket (boreholes.ticket.manage). */
export async function reopenTicketAction(fd: FormData) {
  const { siteId, me, path, back, ctx } = await ctxFor(fd);
  if (!permissions.can(me.user, "boreholes.ticket.manage", { stream: "boreholes", siteId })) back({ error: "tk_forbidden" });
  const r = await reopenTicket(ctx, siteId, str(fd, "ticketId"));
  revalidatePath(path);
  if (r.ok) back({ ok: "reopened" });
  back({ error: r.ok ? "" : r.reason });
}
