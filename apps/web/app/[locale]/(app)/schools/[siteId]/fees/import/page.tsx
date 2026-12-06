import { currentYear, live, schoolsEn, schoolsFr } from "@eu/schools";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { NoAccess } from "@/components/no-access";
import { classCode } from "@/lib/pupil-import";
import { can, schoolFor, signedIn, today, tr as trFor } from "@/lib/schools";
import { byLevel } from "../../labels";
import { NotSetUp } from "../../not-set-up";
import { FeeImportWizard } from "./wizard";

export const dynamic = "force-dynamic";

/** Bulk import of past payments (?kind=payments) or exemptions (?kind=exemptions) from a CSV file. */
export default async function ImportFees({ params, searchParams }: { params: Promise<{ locale: string; siteId: string }>; searchParams: Promise<{ kind?: string }> }) {
  const p = await params;
  const kind = (await searchParams).kind === "exemptions" ? "exemptions" : "payments";
  const { me, locale } = await signedIn(p.locale);
  const tr = trFor(locale);
  const ok = can(me, "payment.import", p.siteId) && (kind === "payments" ? can(me, "payment.write", p.siteId) : can(me, "school.configure", p.siteId));
  if (!ok) return <NoAccess locale={locale} reason={tr("common.forbidden")} />;
  const d = await schoolFor(me, p.siteId);
  const date = today();
  const year = currentYear(d, date);
  const classes = live(d.classes).sort(byLevel);
  const thisYear = year ? classes.filter((c) => c.academicYearId === year.id) : [];
  const items = year ? live(d.feeItems).filter((i) => i.academicYearId === year.id).sort((a, b) => (a.dueOn < b.dueOn ? -1 : 1)) : [];
  const base = `/${locale}/schools/${p.siteId}/fees`;
  return (
    <>
      <div className="list-head">
        <Link className="btn ghost" href={base}><Icon name="back" size={16} />{tr("nav.fees")}</Link>
        <Link className="btn ghost" href={`${base}/import?kind=${kind === "payments" ? "exemptions" : "payments"}`}>{tr(kind === "payments" ? "fimport.openExemptions" : "fimport.openPayments")}</Link>
      </div>
      {!year && <NotSetUp me={me} siteId={p.siteId} locale={locale} what="fees" />}
      <FeeImportWizard
        key={kind}
        kind={kind}
        locale={locale}
        siteId={p.siteId}
        base={base}
        codes={thisYear.map((c) => classCode(c, classes, locale))}
        items={items.map((i) => ({ id: i.id, label: `${i.name} · ${i.levels.join(", ")}` }))}
        l={(locale === "fr" ? schoolsFr : schoolsEn).fimport}
      />
    </>
  );
}
