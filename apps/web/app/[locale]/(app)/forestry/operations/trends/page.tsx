/** Forestry operations trends: one small bar chart per measure, week by week, and the table behind them. */
import Link from "next/link";
import { t } from "@eu/core/i18n";
import { addDays, weekStartOf } from "@eu/forestry";
import { loadOpsTrends } from "@eu/forestry/server";
import { titled } from "@/lib/meta";
import { db } from "@/lib/http";
import { todayDrc } from "@/lib/dates";
import { fmtDate, fmtNum } from "@/lib/format";
import { Section, Table } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Denied, loadOpsPage, OpsHeader, T, withWeek } from "../shared";

export const dynamic = "force-dynamic";
export const generateMetadata = titled((l) => `${t(l, "forestry.ops.tab.trends")} · ${t(l, "forestry.ops.title")}`);

const RANGES = [12, 26, 52] as const;
type Measure = "labour" | "pots" | "seeds" | "haWeeded" | "weedingMdPerHa";

export default async function OpsTrendsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ week?: string; n?: string }> }) {
  const sp = await searchParams;
  const p = await loadOpsPage(params, Promise.resolve({ week: sp.week }));
  if ("denied" in p) return <Denied locale={p.denied} />;
  const { locale, base, week } = p;
  const L = T(locale);
  const n = (RANGES as readonly number[]).includes(Number(sp.n)) ? Number(sp.n) : 12;
  const to = weekStartOf(todayDrc());
  const from = addDays(to, -7 * (n - 1));
  const all = await loadOpsTrends(db(), from, to);
  // Start at the first week with work (at least 4 weeks shown), so a new log isn't a mostly empty chart.
  const firstWork = all.findIndex((w) => w.entries > 0);
  const weeks = firstWork < 0 ? all : all.slice(Math.min(firstWork, Math.max(0, all.length - 4)));
  const any = weeks.some((w) => w.entries > 0);
  const lu = L("lu");
  const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

  const measures: { key: Measure; label: string; dp: number; sum: boolean }[] = [
    { key: "labour", label: L("trends.labour", { lu }), dp: 1, sum: true },
    { key: "pots", label: L("trends.pots"), dp: 0, sum: true },
    { key: "seeds", label: L("trends.seeds"), dp: 0, sum: true },
    { key: "haWeeded", label: L("trends.ha_weeded"), dp: 2, sum: true },
    { key: "weedingMdPerHa", label: L("trends.md_ha"), dp: 2, sum: false },
  ];

  return (
    <section className="module ops">
      <OpsHeader p={p} tab="trends" weekbar={false} />
      <div className="ops-trend-bar">
        <div className="seg" role="group">
          {RANGES.map((r) => (
            <Link key={r} className="btn ghost sm" aria-pressed={r === n} href={`${base}/trends?${new URLSearchParams({ n: String(r), week })}`}>{L("trends.range", { n: r })}</Link>
          ))}
        </div>
        <a className="btn ghost sm" href={`/api/forestry/ops/export?${new URLSearchParams({ format: "csv", from, to: addDays(to, 6), locale })}`} download><Icon name="download" size={15} />{L("trends.csv")}</a>
      </div>

      {!any ? <p className="muted">{L("trends.empty")}</p> : (
        <>
          <div className="ops-trends">
            {measures.map((m) => {
              const vals = weeks.map((w) => w[m.key]);
              const nums = vals.filter((v): v is number => v != null);
              const total = nums.reduce((s, v) => s + v, 0);
              const withWork = weeks.filter((w) => w.entries > 0).length || 1;
              const latest = [...weeks].reverse().find((w) => w.entries > 0);
              const summary = m.sum
                ? `${L("trends.total", { n: fmtNum(total, locale, m.dp) })} · ${L("trends.avg", { n: fmtNum(total / withWork, locale, m.dp) })}`
                : L("trends.latest", { n: latest?.[m.key] == null ? "—" : fmtNum(latest[m.key] as number, locale, m.dp) });
              return (
                <figure key={m.key} className="ops-chart">
                  <figcaption><strong>{m.label}</strong><span className="muted small">{summary}</span></figcaption>
                  <Bars values={vals} labels={weeks.map((w) => short(w.weekStart))} fmt={(v) => fmtNum(v, locale, m.dp)}
                    hrefs={weeks.map((w) => withWeek(base, w.weekStart))}
                    aria={L("trends.chart_label", { name: m.label, from: short(weeks[0]!.weekStart), to: short(to) })} />
                </figure>
              );
            })}
          </div>

          <Section id="table" title={L("trends.title")} icon="list" flush>
            <Table flush rows={[...weeks].reverse()} rowKey={(w) => w.weekStart} empty="" rowClass={(w) => (w.entries ? undefined : "ops-off")} columns={[
              { key: "w", header: L("trends.week"), render: (w) => <Link href={withWeek(base, w.weekStart)}>{fmtDate(w.weekStart, locale)}</Link> },
              { key: "s", header: L("hse.status_label"), render: (w) => (w.entries ? <span className={`pill ${w.status === "signed_off" ? "good" : w.status === "submitted" ? "warn" : ""}`}>{L(`status.${w.status}`)}</span> : "") },
              ...measures.map((m) => ({ key: m.key, header: m.label, numeric: true, render: (w: (typeof weeks)[number]) => (w[m.key] == null || (!w[m.key] && !w.entries) ? "—" : fmtNum(w[m.key] as number, locale, m.dp)) })),
            ]} />
          </Section>
        </>
      )}
    </section>
  );
}

/** A single-series weekly bar chart: bars from a zero baseline, the latest and largest values labelled, a hover title on every bar. */
function Bars({ values, labels, fmt, aria, hrefs }: { values: (number | null)[]; labels: string[]; fmt: (v: number) => string; aria: string; hrefs: string[] }) {
  const W = 320, H = 132, top = 18, bottom = 20, gap = 2;
  const max = Math.max(0, ...values.map((v) => v ?? 0)) || 1;
  const bw = W / values.length;
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const iMax = values.reduce<number>((best, v, i) => ((v ?? -1) > (values[best] ?? -1) ? i : best), 0);
  const iLast = values.length - 1;
  const every = Math.ceil(values.length / 6);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria} className="ops-bars">
      <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} className="axis" />
      {values.map((v, i) => {
        const x = i * bw + gap / 2;
        const h = v ? Math.max(1, H - bottom - y(v)) : 0;
        return (
          <a key={i} href={hrefs[i]}>
            <title>{`${labels[i]}: ${v == null ? "—" : fmt(v)}`}</title>
            <rect className="hit" x={i * bw} y={0} width={bw} height={H} />
            {h > 0 && <path className="bar" d={roundTop(x, H - bottom - h, Math.max(1, bw - gap), h, Math.min(4, (bw - gap) / 2))} />}
            {(i === iMax || i === iLast) && v != null && v > 0 && <text x={x + (bw - gap) / 2} y={H - bottom - h - 5} textAnchor={i === iLast ? "end" : "middle"} className="val">{fmt(v)}</text>}
            {i % every === 0 && <text x={x + (bw - gap) / 2} y={H - 5} textAnchor="middle" className="tick">{labels[i]}</text>}
          </a>
        );
      })}
    </svg>
  );
}

/** A bar with rounded top corners, square at the baseline. */
function roundTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
