"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { MultiPolygon } from "geojson";
import { featureCollection } from "@eu/maps";
import { MapView } from "@eu/maps/web";
import { fmtDate, fmtNum } from "@/lib/format";
import { DeleteSite, type DeleteLabels } from "@/components/delete-site";

export interface PlotItem {
  siteId: string;
  code: string;
  village: string;
  status: string;
  geom: MultiPolygon | null;
  geomApproved: boolean;
  areaHa: number;
  plantedPerHa: number;
  outcome: string;
  plantedOn: string | null;
  plants: number;
  survivalPct: number | null;
}

const OUTCOME_COLORS: Record<string, string> = {
  counted: "#1C6B33",
  below_density: "#E8A827",
  missing_evidence: "#E8A827",
  not_planted: "#9AA39A",
  no_authoritative_boundary: "#B3261E",
};
const OUTCOME_ICON: Record<string, string> = {
  counted: "✓", below_density: "▲", missing_evidence: "▲", not_planted: "○", no_authoritative_boundary: "✕",
};
type Filter = "all" | "unapproved" | "not_counted";

/** Days since the last weeding, for the "Last weeding" map colouring. */
export interface WeedingInfo { band: "recent" | "due" | "overdue" | "never"; lastWeeding: string | null; daysSince: number | null }
const WEEDING_COLORS: Record<WeedingInfo["band"], string> = { recent: "#1C6B33", due: "#E8A827", overdue: "#B3261E", never: "#9AA39A" };
const WEEDING_ICON: Record<WeedingInfo["band"], string> = { recent: "✓", due: "▲", overdue: "✕", never: "○" };
export interface WeedingLabels { colourBy: string; outcome: string; weeding: string; lastWeeded: string; bands: Record<WeedingInfo["band"], string> }

/** Map plus list of plots. A row or a polygon opens the plot; search and chips narrow the list. */
export function PlotsView({ locale, stream, plots, labels, del, weeding, weedingLabels }: {
  /** Set when the person can read forestry operations: adds the weeding colouring and column. */
  weeding?: Record<string, WeedingInfo>;
  weedingLabels?: WeedingLabels;
  locale: string;
  /** Set for system administrators: a per-row archive button. */
  del?: DeleteLabels;
  stream: string;
  plots: PlotItem[];
  labels: { plot: string; village: string; area: string; perHa: string; outcome: string; unapproved: string; plantedOn: string; plants: string; survival: string;
    search: string; noMatch: string; shown: string; filters: Record<Filter, string>;
    outcomes: Record<string, string>; statuses: Record<string, string> };
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [colourBy, setColourBy] = useState<"outcome" | "weeding">("outcome");
  const byWeeding = colourBy === "weeding" && !!weeding;
  const href = (id: string) => `/${locale}/forestry/${stream}/${id}`;
  const shown = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase();
    return plots.filter((p) =>
      (!needle || p.code.toLocaleLowerCase().includes(needle) || p.village.toLocaleLowerCase().includes(needle)) &&
      (filter === "all" || (filter === "unapproved" && !p.geomApproved) || (filter === "not_counted" && p.outcome !== "counted")));
  }, [plots, q, filter]);
  const data = useMemo(
    () => featureCollection(shown.map((p) => ({ id: p.siteId, geometry: p.geom, properties: { code: p.code, outcome: p.outcome, weeding: weeding?.[p.siteId]?.band ?? "never", approved: p.geomApproved } }))),
    [shown, weeding],
  );
  const overlays = useMemo(() => [byWeeding
    ? { id: `plots-${stream}-weeding`, kind: "fill" as const, data, colorBy: "weeding", colors: WEEDING_COLORS, defaultColor: "#9AA39A", labelBy: "code", solidWhen: "approved" }
    : { id: `plots-${stream}`, kind: "fill" as const, data, colorBy: "outcome", colors: OUTCOME_COLORS, defaultColor: "#9AA39A", labelBy: "code", solidWhen: "approved" }], [data, stream, byWeeding]);
  const fmt = (n: number, d = 2) => fmtNum(n, locale, d);

  return (
    <div className="map-list">
      <div className="map-pane">
        {weeding && weedingLabels && (
          <div className="map-colour">
            <span className="muted small">{weedingLabels.colourBy}</span>
            <div className="seg" role="group" aria-label={weedingLabels.colourBy}>
              <button type="button" aria-pressed={!byWeeding} onClick={() => setColourBy("outcome")}>{weedingLabels.outcome}</button>
              <button type="button" aria-pressed={byWeeding} onClick={() => setColourBy("weeding")}>{weedingLabels.weeding}</button>
            </div>
          </div>
        )}
        <MapView overlays={overlays} onSelect={(id) => { if (id) router.push(href(id)); }} ariaLabel={labels.plot} />
        {byWeeding && weedingLabels && (
          <ul className="map-legend">
            {(["recent", "due", "overdue", "never"] as const).map((b) => <li key={b}><i style={{ background: WEEDING_COLORS[b] }} aria-hidden />{WEEDING_ICON[b]} {weedingLabels.bands[b]}</li>)}
          </ul>
        )}
        <p className="muted small" style={{ margin: "6px 12px" }}>{labels.unapproved}</p>
      </div>
      <div className="list-pane">
        <div className="list-tools">
          <input className="ctl search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={labels.search} aria-label={labels.search} />
          <div className="seg" role="group">
            {(Object.keys(labels.filters) as Filter[]).map((k) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{labels.filters[k]}</button>
            ))}
          </div>
          <span className="list-count">{labels.shown.replace("{n}", String(shown.length)).replace("{total}", String(plots.length))}</span>
        </div>
        {shown.length === 0 ? <p className="muted" style={{ padding: 16 }}>{labels.noMatch}</p> : (
          <table className="grid stack">
            <thead>
              <tr><th>{labels.plot}</th><th>{labels.village}</th><th className="num">{labels.area}</th><th>{labels.plantedOn}</th><th className="num">{labels.plants}</th><th className="num">{labels.perHa}</th><th className="num">{labels.survival}</th><th>{labels.outcome}</th>{weeding && weedingLabels && <th>{weedingLabels.lastWeeded}</th>}{del && <th className="actions-col"><span className="sr-only">{del.action}</span></th>}</tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.siteId} onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button,dialog")) router.push(href(p.siteId)); }}>
                  <td><Link className="row-link" href={href(p.siteId)}>{p.code}</Link><br /><span className="muted small">{labels.statuses[p.status] ?? p.status}</span></td>
                  <td data-label={labels.village}>{p.village}</td>
                  <td className="num" data-label={labels.area}>{fmt(p.areaHa)}</td>
                  <td className="nowrap" data-label={labels.plantedOn}>{fmtDate(p.plantedOn, locale)}</td>
                  <td className="num" data-label={labels.plants}>{p.plants ? fmt(p.plants, 0) : "—"}</td>
                  <td className="num" data-label={labels.perHa}>{fmt(p.plantedPerHa, 0)}</td>
                  <td className="num" data-label={labels.survival}>{p.survivalPct === null ? "—" : `${fmt(p.survivalPct, 0)} %`}</td>
                  <td data-label={labels.outcome}><span className="badge" style={{ borderColor: OUTCOME_COLORS[p.outcome] }}>{OUTCOME_ICON[p.outcome]} {labels.outcomes[p.outcome]}</span></td>
                  {weeding && weedingLabels && (() => {
                    const w = weeding[p.siteId] ?? { band: "never" as const, lastWeeding: null, daysSince: null };
                    return <td className="nowrap" data-label={weedingLabels.lastWeeded}><span className="badge" style={{ borderColor: WEEDING_COLORS[w.band] }} title={weedingLabels.bands[w.band]}>{WEEDING_ICON[w.band]} {w.lastWeeding ? fmtDate(w.lastWeeding, locale) : "—"}</span></td>;
                  })()}
                  {del && <td className="row-actions" onClick={(e) => e.stopPropagation()}><DeleteSite siteId={p.siteId} kind="plot" name={p.code} locale={locale === "en" ? "en" : "fr"} back={`/${locale}/forestry/${stream}`} labels={del} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
