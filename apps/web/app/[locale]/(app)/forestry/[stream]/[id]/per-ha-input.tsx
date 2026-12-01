"use client";
import { useState } from "react";

/**
 * Bamboo planting figures (Roshan, 1 Dec 2026): the hectares this planting covered (pre-filled with
 * the whole plot) and plants per hectare for each species, with the total each stands for worked
 * out as the user types.
 */
export function PerHaFields({ species, defaults, plotAreaHa, defaultAreaHa, locale, labels }: {
  species: { key: string; label: string }[];
  defaults: Record<string, number>;
  plotAreaHa: number;
  defaultAreaHa: number;
  locale: string;
  labels: { area: string; areaHint: string; unit: string; total: string; optional: string };
}) {
  const fmt = (x: number, d = 0) => x.toLocaleString(locale === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: d });
  const parse = (v: string) => Number(v.replace(/[\s ]/g, "").replace(",", "."));
  const [area, setArea] = useState(defaultAreaHa > 0 ? fmt(defaultAreaHa, 2).replace(/\s/g, "") : "");
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(species.map((s) => [s.key, defaults[s.key] != null ? String(defaults[s.key]) : ""])));
  const ha = parse(area);
  const haOk = Number.isFinite(ha) && ha > 0;
  return (
    <>
      <label className="fld s4">
        <span className="fld-label">{labels.area}</span>
        <input type="hidden" name="plotAreaHa" value={plotAreaHa} />
        <span className="fld-ctl"><span className="input-unit">
          <input name="areaPlantedHa" inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} />
          <span className="unit muted small">ha</span>
        </span></span>
        <span className="fld-msg"><span className="fld-hint">{labels.areaHint.replace("{ha}", fmt(plotAreaHa, 2))}</span></span>
      </label>
      {species.map((s) => {
        const n = parse(v[s.key] ?? "");
        const total = Number.isFinite(n) && n > 0 && haOk ? Math.round(n * Math.min(ha, plotAreaHa || ha)) : null;
        return (
          <label key={s.key} className="fld s4">
            <span className="fld-label"><em>{s.label}</em><span className="fld-opt">{labels.optional}</span></span>
            <span className="fld-ctl"><span className="input-unit">
              <input name={`perha:${s.key}`} inputMode="numeric" pattern="[0-9 ]*" value={v[s.key] ?? ""} onChange={(e) => setV({ ...v, [s.key]: e.target.value })} />
              <span className="unit muted small">{labels.unit}</span>
            </span></span>
            <span className="fld-msg" aria-live="polite">{total !== null && <span className="fld-hint">{labels.total} {fmt(total)}</span>}</span>
          </label>
        );
      })}
    </>
  );
}
