/**
 * Forestry operations exports: the weekly report as an Excel workbook (?week=), or the raw work
 * log as CSV (?format=csv&from=&to=, at most a year). Every export is written to the audit log.
 */
import { inArray } from "drizzle-orm";
import { isLocale, type Locale } from "@eu/core/i18n";
import { auditLog, users } from "@eu/db";
import { addDays, isMonday, OPS, weekStartOf } from "@eu/forestry";
import { loadOpsCatalogue, loadOpsEntriesBetween, loadOpsPlots, loadOpsWeek } from "@eu/forestry/server";
import { toCsv } from "@/lib/csv";
import { isIsoDate, todayDrc } from "@/lib/dates";
import { authenticate, db, json } from "@/lib/http";
import { permissions } from "@/lib/registry";
import { entriesTable, weekWorkbook } from "@/lib/forestry-workbook";
import { buildXlsx } from "@/lib/xlsx";
import { t } from "@eu/core/i18n";

/* eslint-disable @typescript-eslint/no-explicit-any */

async function userNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  if (!list.length) return new Map();
  const rows = await (db() as any).select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, list));
  return new Map(rows.map((r: { id: string; name: string }) => [r.id, r.name]));
}

export async function GET(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return auth.res;
  const user = auth.principal.user;
  if (!permissions.can(user, OPS.read, { stream: "forestry" })) return json({ error: "forbidden" }, 403);
  const url = new URL(req.url);
  const q = (k: string) => url.searchParams.get(k) ?? "";
  const locale: Locale = isLocale(q("locale")) ? (q("locale") as Locale) : isLocale(auth.principal.locale ?? "") ? (auth.principal.locale as Locale) : "fr";
  const today = todayDrc();
  const audit = (recordId: string, note: string) =>
    (db() as any).insert(auditLog).values({ entity: "forestry.ops_export", recordId, scopeId: "forestry", op: "export", userId: user.id, note });

  if (q("format") === "csv") {
    const from = q("from"), to = q("to") || today;
    if (!isIsoDate(from) || !isIsoDate(to) || from > to || to > addDays(from, 370)) return json({ error: "invalid_range" }, 400);
    const [entries, catalogue, plots] = await Promise.all([loadOpsEntriesBetween(db(), from, to), loadOpsCatalogue(db()), loadOpsPlots(db())]);
    const rows = entriesTable(entries, catalogue.activities, locale, {
      plots: new Map(plots.map((p) => [p.siteId, p.code])), species: new Map(catalogue.species.map((s) => [s.key, s.name])), names: await userNames(entries.map((e) => e.createdBy)),
    });
    await audit(`entries:${from}:${to}`, `${rows.length - 1} rows`);
    return new Response(toCsv(rows, locale), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${t(locale, "forestry.ops.export.entries_file")}-${from}-${to}.csv"`,
        "cache-control": "no-store",
      },
    });
  }

  const week = q("week");
  if (!isMonday(week) || week > weekStartOf(today)) return json({ error: "invalid_week" }, 400);
  const data = await loadOpsWeek(db(), week);
  const names = await userNames([...data.entries.map((e) => e.createdBy), data.week.signedOffBy, data.week.submittedBy]);
  const bytes = buildXlsx(weekWorkbook(data, locale, { names, exportedOn: today }));
  await audit(`week:${week}`, `${data.entries.length} entries`);
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${t(locale, "forestry.ops.export.file")}-${week}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
