import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isLocale, t, type Locale } from "@eu/core/i18n";
import { currentPrincipal } from "@/lib/session";
import { permissions } from "@/lib/registry";
import { todayDrc } from "@/lib/dates";
import { titled } from "@/lib/meta";
import { assignableUsers, loadTickets, loadTicketTypes } from "@/lib/borehole-tickets";
import { NoAccess } from "@/components/no-access";
import { Icon } from "@/components/icons";
import { Notice, PageHeader, Section } from "@/components/ui";
import { TicketTable, ticketMessages, type TicketUi } from "../tickets-ui";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("boreholes.tk.all_title");

const FILTERS = ["all", "mine", "overdue", "unassigned", "faults", "tasks"] as const;
type Filter = (typeof FILTERS)[number];

/** Every open ticket and task across boreholes, for the stream lead and the technicians. */
export default async function TicketsPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ show?: string; ok?: string; error?: string }>;
}) {
  const { locale: l } = await params;
  if (!isLocale(l)) notFound();
  const locale: Locale = l;
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  const b = (k: string, v?: Record<string, string | number>) => t(locale, `boreholes.${k}`, v);
  if (!permissions.can(me.user, "boreholes.read", { stream: "boreholes" })) return <NoAccess locale={locale} reason={b("forbidden")} />;
  const sp = await searchParams;
  const show: Filter = (FILTERS as readonly string[]).includes(sp.show ?? "") ? (sp.show as Filter) : "all";
  const today = todayDrc();
  const canManage = permissions.can(me.user, "boreholes.ticket.manage", { stream: "boreholes" });
  const [all, types, people] = await Promise.all([loadTickets({ openOnly: true, today }), loadTicketTypes(), canManage ? assignableUsers() : Promise.resolve([])]);
  // Site-scoped users only see their own boreholes' tickets.
  const mine = all.filter((r) => permissions.can(me.user, "boreholes.read", { stream: "boreholes", siteId: r.siteId }));
  const rows = mine.filter((r) => show === "all" || (show === "mine" && r.assigneeId === me.user.id) || (show === "overdue" && r.status === "overdue")
    || (show === "unassigned" && !r.assigneeId) || (show === "faults" && r.kind === "fault") || (show === "tasks" && r.kind === "task"));
  const f = (k: string) => t(locale, `ui.form.${k}`);
  const ui: TicketUi = { locale, b, f, today, types, people, back: `/${locale}/boreholes/tickets`, canManage,
    canClose: permissions.can(me.user, "boreholes.fault.write", { stream: "boreholes" }) };
  const msg = ticketMessages(b, sp);
  const count = (x: Filter) => mine.filter((r) => x === "all" || (x === "mine" && r.assigneeId === me.user.id) || (x === "overdue" && r.status === "overdue")
    || (x === "unassigned" && !r.assigneeId) || (x === "faults" && r.kind === "fault") || (x === "tasks" && r.kind === "task")).length;

  return (
    <section className="module" data-stream="boreholes">
      <Link className="back-link" href={`/${locale}/boreholes`}><Icon name="back" size={16} />{b("detail.back")}</Link>
      <PageHeader icon={<Icon name="alert" size={24} />} eyebrow={b("title")} title={b("tk.all_title")} subtitle={b("tk.all_subtitle")} />
      {msg.ok && <Notice tone="success">{msg.ok}</Notice>}
      {(msg.error || (sp.error && !msg.error)) && <Notice tone="error">{msg.error ?? b("err.unknown", { reason: sp.error! })}</Notice>}
      <nav className="seg-links" aria-label={b("tk.all_title")} style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "4px 0 16px" }}>
        {FILTERS.map((x) => (
          <Link key={x} href={`/${locale}/boreholes/tickets${x === "all" ? "" : `?show=${x}`}`} className={x === show ? "btn sm" : "btn secondary sm"} aria-current={x === show ? "page" : undefined}>
            {b(`tk.filter.${x}`)} <span className="fsec-count">{count(x)}</span>
          </Link>
        ))}
      </nav>
      <Section id="tickets" icon="list" title={b(`tk.filter.${show}`)} count={rows.length} flush>
        <TicketTable ui={ui} rows={rows} withBorehole empty={b("tk.none")} />
      </Section>
    </section>
  );
}
