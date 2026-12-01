"use client";
import { useState } from "react";

/**
 * Plants per hectare for one species, with the total it stands for on this plot worked out as the
 * user types (bamboo, Roshan 1 Dec 2026: "the total is calculated from the parcel area").
 */
export function PerHaInput({ name, defaultValue, areaHa, locale, unit, totalLabel }: {
  name: string; defaultValue?: number; areaHa: number; locale: string; unit: string; totalLabel: string;
}) {
  const [v, setV] = useState(defaultValue != null ? String(defaultValue) : "");
  const n = Number(v.replace(/[\s ]/g, ""));
  const total = Number.isFinite(n) && n > 0 && areaHa > 0 ? Math.round(n * areaHa) : null;
  const fmt = (x: number) => x.toLocaleString(locale === "fr" ? "fr-FR" : "en-GB");
  return (
    <>
      <span className="input-unit">
        <input name={name} inputMode="numeric" pattern="[0-9 ]*" value={v} onChange={(e) => setV(e.target.value)} aria-describedby={`${name}-total`} />
        <span className="unit muted small">{unit}</span>
      </span>
      <span id={`${name}-total`} className="muted small" aria-live="polite" style={{ display: "block", marginTop: 4, minHeight: "1.2em" }}>
        {total !== null ? `${totalLabel} ${fmt(total)}` : ""}
      </span>
    </>
  );
}
