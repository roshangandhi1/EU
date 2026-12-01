/** Forestry operations: the week as a day-by-day grid, like the old weekly workbook. */
import { OPS_SECTIONS } from "@eu/forestry";
import { titled } from "@/lib/meta";
import { fmtNum } from "@/lib/format";
import { Section } from "@/components/ui";
import { activityName, dayLabel, Denied, loadOpsPage, OpsHeader, T, type SP } from "../shared";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("forestry.ops.tab.daily");

export default async function OpsDailyPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: SP }) {
  const p = await loadOpsPage(params, searchParams);
  if ("denied" in p) return <Denied locale={p.denied} />;
  const { locale, data } = p;
  const L = T(locale);
  const r = data.report;
  const acts = new Map(data.catalogue.activities.map((a) => [a.key, a]));
  const days = r.days;
  const n = (v: number | null | undefined, d = 2) => (v == null || v === 0 ? "" : fmtNum(v, locale, d));
  const totalByDay = days.map((_, i) => OPS_SECTIONS.reduce((s, k) => s + (r.dailyLabour[k]?.[i] ?? 0), 0));
  return (
    <section className="module ops">
      <OpsHeader p={p} tab="daily" />
      <Section id="grid" title={L("daily.title")} description={L("daily.hint")} flush>
        <div className="ops-grid-wrap">
          <table className="ops-grid">
            <thead>
              <tr>
                <th scope="col">{L("col.activity")}</th>
                {days.map((d) => <th key={d} scope="col" className="num">{dayLabel(d, locale)}</th>)}
                <th scope="col" className="num">{L("col.total")}</th>
              </tr>
            </thead>
            {OPS_SECTIONS.map((sec) => {
              const rows = r.daily.filter((x) => x.section === sec);
              if (!rows.length) return null;
              return (
                <tbody key={sec}>
                  <tr className="ops-grid-sec"><th colSpan={days.length + 2} scope="colgroup">{L(`section.${sec}`)}</th></tr>
                  {rows.map((x) => {
                    const labourOnly = x.unit === "none";
                    const vals = labourOnly ? x.mandays : x.values;
                    const total = vals.reduce<number>((s, v) => s + (v ?? 0), 0);
                    return (
                      <tr key={x.key}>
                        <th scope="row">{activityName(acts.get(x.key), x.key, locale)}<span className="muted small"> · {labourOnly ? L("lu") : L(`unit.${x.unit}`)}</span></th>
                        {vals.map((v, i) => <td key={i} className="num">{n(v)}</td>)}
                        <td className="num"><strong>{n(total)}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
            <tbody>
              <tr className="ops-grid-sec"><th colSpan={days.length + 2} scope="colgroup">{L("daily.labour")}</th></tr>
              {OPS_SECTIONS.filter((k) => (r.labour.bySection[k] ?? 0) > 0).map((k) => (
                <tr key={k}>
                  <th scope="row">{L(`section.${k}`)}</th>
                  {r.dailyLabour[k].map((v, i) => <td key={i} className="num">{n(v, 1)}</td>)}
                  <td className="num">{n(r.labour.bySection[k], 1)}</td>
                </tr>
              ))}
              <tr className="ops-grid-total">
                <th scope="row">{L("daily.total")}</th>
                {totalByDay.map((v, i) => <td key={i} className="num">{n(v, 1)}</td>)}
                <td className="num">{n(r.labour.total, 1)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>
    </section>
  );
}
