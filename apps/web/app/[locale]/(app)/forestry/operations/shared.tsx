/**
 * Shared pieces of the forestry operations pages: loading a week, the page header with week
 * navigation and the sign-off workflow, tabs, and display helpers.
 */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { inArray } from "drizzle-orm";
import { isLocale, t, type Locale } from "@eu/core/i18n";
import { users } from "@eu/db";
import { addDays, OPS, plantingIdOf, weekStartOf, isMonday, type OpsActivity } from "@eu/forestry";
import { latestWeekWithWork, loadOpsWeek, type OpsWeekData } from "@eu/forestry/server";
import { currentPrincipal } from "@/lib/session";
import { db } from "@/lib/http";
import { permissions } from "@/lib/registry";
import { todayDrc } from "@/lib/dates";
import { fmtDate, fmtNum, intlLocale } from "@/lib/format";
import { Notice, PageHeader } from "@/components/ui";
import { Icon } from "@/components/icons";
import { NoAccess } from "@/components/no-access";
import { submitWeekAction, signOffWeekAction, reopenWeekAction } from "./actions";
import { ConfirmButton, SubmitButton } from "@/components/ui";
import s from "@/components/ui/ui.module.css";
import { PrintButton } from "@/components/print-button";

export type Tab = "report" | "daily" | "entries" | "hse" | "comments" | "trends" | "setup";
export type SP = Promise<{ week?: string; ok?: string; error?: string; reason?: string; section?: string }>;

export interface OpsPage {
  locale: Locale;
  week: string;
  data: OpsWeekData;
  can: { write: boolean; void: boolean; submit: boolean; signoff: boolean; setup: boolean };
  names: Map<string, string>;
  sp: Awaited<SP>;
  base: string;
}

/** Auth, the week asked for (default: the latest week with work), and its data. */
export async function loadOpsPage(params: Promise<{ locale: string }>, searchParams: SP): Promise<OpsPage | { denied: Locale }> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  const F = { stream: "forestry" as const };
  if (!permissions.can(me.user, OPS.read, F)) return { denied: locale };
  const sp = await searchParams;
  const thisMonday = weekStartOf(todayDrc());
  const week = sp.week && isMonday(sp.week) && sp.week <= thisMonday ? sp.week : await latestWeekWithWork(db(), thisMonday);
  const data = await loadOpsWeek(db(), week);
  const ids = [...new Set([...data.entries.map((e) => e.createdBy), data.week.signedOffBy, data.week.submittedBy].filter((x): x is string => !!x))];
  const rows = ids.length ? await (db() as any).select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)) : [];
  return {
    locale, week, data, sp, base: `/${locale}/forestry/operations`,
    names: new Map(rows.map((r: { id: string; name: string }) => [r.id, r.name])),
    can: {
      write: permissions.can(me.user, OPS.write, F),
      void: permissions.can(me.user, OPS.void, F),
      submit: permissions.can(me.user, OPS.submit, F),
      signoff: permissions.can(me.user, OPS.signoff, F),
      setup: permissions.can(me.user, OPS.setup, F),
    },
  };
}

export const Denied = ({ locale }: { locale: Locale }) => <NoAccess locale={locale} reason={t(locale, "forestry.ops.forbidden")} />;

export const T = (locale: Locale) => (k: string, v?: Record<string, string | number>) => t(locale, `forestry.ops.${k}`, v);

/** "Mon 23 Nov" */
export function dayLabel(iso: string, locale: string, long = false): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString(intlLocale(locale), { weekday: long ? "long" : "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export const activityName = (a: Pick<OpsActivity, "nameEn" | "nameFr"> | undefined, key: string, locale: Locale) => (a ? (locale === "fr" ? a.nameFr : a.nameEn) : key);

/** Quantity with its unit, "3 ha", "15 950 pots"; labour-only work shows "—". */
export function qty(n: number | null | undefined, unit: string, locale: Locale): string {
  if (n == null || unit === "none") return "—";
  return `${fmtNum(n, locale, 2)} ${t(locale, `forestry.ops.unit.${unit}`)}`;
}

export const pct = (p: number | null, locale: Locale) => (p == null ? "—" : `${fmtNum(p * 100, locale, 0)} %`.replace(locale === "en" ? " %" : "%", "%"));

export const withWeek = (base: string, week: string, extra: Record<string, string> = {}) => `${base}?${new URLSearchParams({ week, ...extra })}`;

/** Planting entries come from the plot's planting record: they open the plot, not the work-log form. */
export function plantingHref(e: { id?: string; plotSiteId?: string | null }, plots: { siteId: string; stream: string }[], locale: string): string | null {
  if (!e.id || !plantingIdOf(e.id) || !e.plotSiteId) return null;
  const stream = plots.find((p) => p.siteId === e.plotSiteId)?.stream;
  return stream ? `/${locale}/forestry/${stream}/${e.plotSiteId}#planting` : null;
}

/** Page header: title, week navigation, status and the submit / sign-off buttons, then tabs. */
export function OpsHeader({ p, tab, weekbar = true }: { p: OpsPage; tab: Tab; weekbar?: boolean }) {
  const { locale, week, data, can, base } = p;
  const L = T(locale);
  const thisMonday = weekStartOf(todayDrc());
  const status = data.week.status;
  const tabs: { key: Tab; href: string; label: string }[] = [
    { key: "report", href: base, label: L("tab.report") },
    { key: "daily", href: `${base}/daily`, label: L("tab.daily") },
    { key: "entries", href: `${base}/entries`, label: L("tab.entries") },
    { key: "hse", href: `${base}/hse`, label: L("tab.hse") },
    { key: "comments", href: `${base}/comments`, label: L("tab.narrative") },
    { key: "trends", href: `${base}/trends`, label: L("tab.trends") },
    ...(can.setup ? [{ key: "setup" as Tab, href: `${base}/setup`, label: L("tab.setup") }] : []),
  ];
  const daysLogged = new Set(data.entries.map((e) => e.workDate).filter((d) => d < addDays(week, 6))).size;
  const statusClass = status === "signed_off" ? "good" : status === "submitted" ? "warn" : "";
  const hidden = <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="week" value={week} /><input type="hidden" name="tab" value={tab} /></>;
  const signed = data.week.signedOffAt;
  return (
    <>
      <PageHeader
        icon={<Icon name="clipboard" size={24} />}
        title={L("title")}
        subtitle={L("subtitle")}
      />
      {weekbar && <div className="ops-weekbar">
        <div className="ops-weeknav">
          <Link className="icon-btn" href={withWeek(tabs.find((x) => x.key === tab)!.href, addDays(week, -7))} aria-label={L("week.prev")} title={L("week.prev")}><Icon name="back" size={18} /></Link>
          <div>
            <strong className="ops-weektitle">{L("week.range", { from: dayLabel(week, locale), to: fmtDate(addDays(week, 5), locale) })}</strong>
            <span className="ops-weekmeta">{L("week.meta", { entries: fmtNum(data.report.entryCount, locale), days: daysLogged })}</span>
          </div>
          {week < thisMonday && <Link className="icon-btn flip" href={withWeek(tabs.find((x) => x.key === tab)!.href, addDays(week, 7))} aria-label={L("week.next")} title={L("week.next")}><Icon name="back" size={18} /></Link>}
          {week !== thisMonday && <Link className="btn ghost sm" href={withWeek(tabs.find((x) => x.key === tab)!.href, thisMonday)}>{L("week.current")}</Link>}
          <span className={`pill ${statusClass}`}>{L(`status.${status}`)}</span>
          {signed && <span className="muted small">{L("signed_off_on", { date: fmtDate(signed, locale) })}{data.week.signedOffBy ? ` · ${p.names.get(data.week.signedOffBy) ?? ""}` : ""}</span>}
          {!signed && data.week.submittedAt && <span className="muted small">{L("submitted_on", { date: fmtDate(data.week.submittedAt, locale) })}{data.week.submittedBy ? ` · ${p.names.get(data.week.submittedBy) ?? ""}` : ""}</span>}
        </div>
        <div className="ops-weekactions">
          <a className="btn ghost sm no-print" href={`/api/forestry/ops/export?${new URLSearchParams({ week, locale })}`} title={L("export.excel_hint")} download><Icon name="download" size={15} />{L("export.excel")}</a>
          <a className="btn ghost sm no-print" href={`/api/forestry/ops/export?${new URLSearchParams({ format: "csv", from: week, to: addDays(week, 6), locale })}`} title={L("export.csv_hint")} download><Icon name="download" size={15} />{L("export.csv")}</a>
          {tab === "report" && <PrintButton label={L("export.print")} className="btn ghost sm no-print" />}
          {status === "draft" && can.submit && !can.signoff && (
            <form action={submitWeekAction}>{hidden}<SubmitButton icon="check" pending={L("saving")}>{L("action.submit")}</SubmitButton></form>
          )}
          {can.signoff && (status !== "signed_off" || data.changedSinceSignOff) && (
            <form action={signOffWeekAction}>{hidden}
              <ConfirmButton label={L(status === "signed_off" ? "action.resign" : "action.signoff")} text={L(status === "signed_off" ? "action.resign" : "action.signoff")} icon="check" variant="primary" small={false}
                confirm={L("action.signoff_confirm")} yes={L(status === "signed_off" ? "action.resign" : "action.signoff")} no={L("cancel")} pending={L("saving")} />
            </form>
          )}
          {can.signoff && status === "signed_off" && (
            <form action={reopenWeekAction}>{hidden}<SubmitButton variant="secondary" icon="undo">{L("action.reopen")}</SubmitButton></form>
          )}
        </div>
      </div>}
      {weekbar && data.changedSinceSignOff && <Notice tone="warning">{L("changed_since")}</Notice>}
      <Flash p={p} />
      <nav className={`${s.tabs} no-print`}>
        {tabs.map((x) => (
          <Link key={x.key} href={withWeek(x.href, week)} className={[s.tab, x.key === tab && s.tabActive].filter(Boolean).join(" ")} aria-current={x.key === tab ? "page" : undefined}>{x.label}</Link>
        ))}
      </nav>
    </>
  );
}

function Flash({ p }: { p: OpsPage }) {
  const L = T(p.locale);
  if (p.sp.ok) return <Notice tone="success">{L(`ok.${p.sp.ok}`)}</Notice>;
  if (p.sp.error) {
    const known = ["forbidden", "signed_off", "invalid", "conflict"].includes(p.sp.error);
    return <Notice tone="error">{known ? L(`error.${p.sp.error}`) : L("error.generic", { reason: p.sp.error })}</Notice>;
  }
  return null;
}
