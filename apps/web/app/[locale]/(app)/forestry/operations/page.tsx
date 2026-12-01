/** Forestry operations: the weekly report, built live from the work log. */
import Link from "next/link";
import { t } from "@eu/core/i18n";
import { titled } from "@/lib/meta";
import { NARRATIVE_KEYS, SPECIES_GROUPS, type ReportRow } from "@eu/forestry";
import { fmtDate, fmtNum } from "@/lib/format";
import { Notice, Section, Stat, Stats, Table } from "@/components/ui";
import { activityName, dayLabel, Denied, loadOpsPage, OpsHeader, pct, qty, T, plantingHref, withWeek, type SP } from "./shared";

export const dynamic = "force-dynamic";
export const generateMetadata = titled((l) => t(l, "forestry.ops.title"));

export default async function OpsReportPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: SP }) {
  const p = await loadOpsPage(params, searchParams);
  if ("denied" in p) return <Denied locale={p.denied} />;
  const { locale, data, week, base, can } = p;
  const L = T(locale);
  const r = data.report;
  const acts = new Map(data.catalogue.activities.map((a) => [a.key, a]));
  const pots = r.sections.flatMap((x) => x.rows).find((x) => x.key === "pot_filling");
  const sown = r.sections.flatMap((x) => x.rows).find((x) => x.key === "seed_sowing");
  const n = (v: number | null | undefined, d = 2) => (v == null ? "—" : fmtNum(v, locale, d));
  const narrative = data.week.narrative;

  const rowCols = [
    { key: "a", header: L("col.activity"), render: (x: ReportRow) => <>{locale === "fr" ? x.nameFr : x.nameEn}{x.missingQuantity > 0 && <span className="pill warn ops-miss">{L("missing")} ×{x.missingQuantity}</span>}</> },
    { key: "t", header: L("col.target"), numeric: true, render: (x: ReportRow) => <span title={x.targetBasis ?? undefined}>{x.target == null ? "—" : qty(x.target, x.unit, locale)}</span> },
    { key: "d", header: L("col.actual"), numeric: true, render: (x: ReportRow) => <strong>{qty(x.actual, x.unit, locale)}</strong> },
    { key: "p", header: L("col.pct"), numeric: true, render: (x: ReportRow) => <PctBar v={x.pct} locale={locale} /> },
    { key: "m", header: L("col.mandays"), numeric: true, render: (x: ReportRow) => n(x.mandays, 1) },
    {
      key: "e", header: L("col.md_ha"), numeric: true, render: (x: ReportRow) => x.mdPerHa == null ? "—" : (
        <span className="ops-eff">
          {n(x.mdPerHa)}
          {x.efficiency && <span className={`pill ${x.efficiency === "on_target" ? "good" : "bad"}`} title={L("efficiency.target", { t: n(x.mdPerHaTarget) })}>{L(`efficiency.${x.efficiency}`)}</span>}
        </span>
      ),
    },
  ];

  return (
    <section className="module ops">
      <OpsHeader p={p} tab="report" />

      <Stats>
        <Stat label={L("tile.labour")} value={L("tile.labour_unit", { n: fmtNum(r.labour.total, locale, 1) })}
          hint={(["nursery", "construction", "bamboo", "miombo", "field", "general"] as const).filter((k) => r.labour.bySection[k] > 0).map((k) => `${L(`section.${k}`)} ${fmtNum(r.labour.bySection[k], locale, 1)}`).join(" · ")} />
        <Stat label={L("tile.pots")} value={fmtNum(pots?.actual ?? 0, locale)} hint={pots?.target ? L("tile.pots_hint", { pct: pct(pots.pct, locale), target: fmtNum(pots.target, locale) }) : undefined} />
        <Stat label={L("tile.sown")} value={fmtNum(sown?.actual ?? 0, locale)} />
        <Stat label={L("tile.incidents")} value={fmtNum(r.hse.incidents, locale)} />
        <Stat label={L("tile.open_actions")} value={fmtNum(r.hse.openActions.length, locale)} />
      </Stats>

      {(can.write || can.signoff) && data.week.status !== "signed_off" && (
        <Section id="gaps" title={L("gaps.title")} icon="alert" count={r.gaps.length || undefined}>
          {r.gaps.length === 0 ? <p className="muted">{L("gaps.none")}</p> : (
            <ul className="ops-gaps">
              {r.gaps.map((g, i) => (
                <li key={i}>
                  {g.entryId && can.write
                    ? <Link href={plantingHref(data.entries.find((e) => e.id === g.entryId) ?? {}, data.plots, locale) ?? withWeek(`${base}/entries`, week, { edit: g.entryId })}>{L(`gaps.${g.kind}`, { activity: activityName(acts.get(g.activityKey ?? ""), g.activityKey ?? "", locale), date: dayLabel(g.date, locale) })}</Link>
                    : L(`gaps.${g.kind}`, { activity: activityName(acts.get(g.activityKey ?? ""), g.activityKey ?? "", locale), date: dayLabel(g.date, locale) })}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {r.sections.filter((x) => x.rows.length > 0).map((x) => (
        <Section key={x.section} id={`sec-${x.section}`} title={L(`section.${x.section}`)} flush
          actions={<span className="muted small">{L("tile.labour_unit", { n: fmtNum(r.labour.bySection[x.section], locale, 1) })}</span>}>
          <Table flush columns={rowCols} rows={x.rows} rowKey={(y) => y.key} empty="" />
        </Section>
      ))}

      <div className="ops-two">
        <Section id="plots" title={L("plots.title")} icon="map" flush count={r.plots.length}>
          <Table flush rows={r.plots} rowKey={(x) => x.siteId} empty={L("entries.empty")} columns={[
            { key: "c", header: L("col.plot"), render: (x) => <strong>{x.code}</strong> },
            { key: "s", header: "", render: (x) => <span className="pill">{x.stream === "bamboo" ? L("section.bamboo") : L("section.miombo")}</span> },
            { key: "w", header: L("col.work"), render: (x) => x.work.map((w) => `${activityName(acts.get(w.key), w.key, locale)} ${w.quantity == null ? "" : qty(w.quantity, acts.get(w.key)?.unit ?? "none", locale)}`.trim()).join(" · ") },
            { key: "l", header: L("col.last_weeded"), render: (x) => (x.lastWeeding ? fmtDate(x.lastWeeding, locale) : "—") },
          ]} />
        </Section>

        <Section id="hse" title={L("hse.title")} icon="shield" actions={<Link className="btn ghost sm" href={withWeek(`${base}/hse`, week)}>{L("tab.hse")}</Link>}>
          <dl className="ops-dl">
            <dt>{L("hse.chemicals")}</dt>
            <dd>{r.hse.chemicals.length === 0 ? <span className="muted">{L("hse.no_chemicals")}</span> : r.hse.chemicals.map((c) => `${c.item}: ${fmtNum(c.quantity, locale, 2)}${c.unit ? ` ${c.unit}` : ""}`).join(" · ")}</dd>
            <dt>{L("hse.incidents")}</dt><dd>{fmtNum(r.hse.incidents, locale)}</dd>
            <dt>{L("hse.challenges")}</dt><dd>{fmtNum(r.hse.challenges, locale)}</dd>
            <dt>{L("hse.open_actions")}</dt>
            <dd>{r.hse.openActions.length === 0 ? "0" : <ul>{r.hse.openActions.map((a) => <li key={a.id}>{a.item}{a.dueOn ? ` (${fmtDate(a.dueOn, locale)})` : ""}</li>)}</ul>}</dd>
          </dl>
        </Section>
      </div>

      <Section id="species" title={L("species.title")} icon="bamboo" flush>
        <Table flush rows={r.species} rowKey={(x) => x.key} empty="" rowClass={(x) => (x.thisWeek > 0 ? "ops-hot" : undefined)} columns={[
          { key: "n", header: L("col.species"), render: (x) => <em>{x.name}</em> },
          { key: "g", header: L("col.group"), render: (x) => L(`group.${x.speciesGroup}`) },
          { key: "b", header: L("col.baseline"), numeric: true, render: (x) => fmtNum(x.baseline, locale) },
          { key: "w", header: L("col.this_week"), numeric: true, render: (x) => (x.thisWeek ? <strong>+{fmtNum(x.thisWeek, locale)}</strong> : "—") },
          { key: "c", header: L("col.cumulative"), numeric: true, render: (x) => fmtNum(x.cumulative, locale) },
        ]} />
        <div className="ops-groups">
          {SPECIES_GROUPS.filter((g) => r.sownByGroup[g].cumulative > 0).map((g) => (
            <span key={g}>{L("species.group_total", { group: L(`group.${g}`) })}: <strong>{fmtNum(r.sownByGroup[g].cumulative, locale)}</strong>{r.sownByGroup[g].thisWeek ? ` (+${fmtNum(r.sownByGroup[g].thisWeek, locale)})` : ""}</span>
          ))}
          {r.unassignedSown > 0 && <span>{L("species.unassigned")}: <strong>{fmtNum(r.unassignedSown, locale)}</strong></span>}
        </div>
      </Section>

      <Section id="comments" title={L("tab.narrative")} icon="list" actions={<Link className="btn ghost sm" href={withWeek(`${base}/comments`, week)}>{L("entries.edit")}</Link>}>
        {NARRATIVE_KEYS.some((k) => narrative[k]) ? (
          <div className="ops-narr">
            {NARRATIVE_KEYS.filter((k) => narrative[k]).map((k) => (
              <div key={k}><h3>{L(`narrative.${k}`)}</h3><ul>{(narrative[k] ?? "").split("\n").filter(Boolean).map((line, i) => <li key={i}>{line}</li>)}</ul></div>
            ))}
          </div>
        ) : <p className="muted">{L("narrative.empty")}</p>}
      </Section>
      {data.week.status === "signed_off" && !data.changedSinceSignOff && <Notice>{L("showing_signed")}</Notice>}
    </section>
  );
}

function PctBar({ v, locale }: { v: number | null; locale: "en" | "fr" }) {
  if (v == null) return <>—</>;
  const tone = v >= 1 ? "good" : v >= 0.75 ? "warn" : "bad";
  return (
    <span className="ops-pct">
      <span className={`ops-bar ${tone}`}><span style={{ width: `${Math.min(100, Math.round(v * 100))}%` }} /></span>
      {pct(v, locale)}
    </span>
  );
}
