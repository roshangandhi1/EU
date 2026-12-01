/** One way to name a species everywhere (forms, tables, map, reports): "Bambusa vulgaris (green)". */
export interface SpeciesOption {
  key: string;
  latin: string;
  en?: string;
  fr?: string;
  native?: boolean;
}

/** "Latin (local name)" in the given language, or the Latin name alone when no local name is set. */
export function speciesLabel(o: SpeciesOption, locale: string): string {
  const local = (locale === "fr" ? o.fr : o.en)?.trim();
  return local && local !== o.latin ? `${o.latin} (${local})` : o.latin;
}

/**
 * Label for a stored species value, which may be a key ("bambusa_vulgaris") or, in older
 * records, the Latin name itself. Unknown values are shown as stored.
 */
export function speciesName(list: readonly SpeciesOption[], value: string, locale: string): string {
  const o = list.find((x) => x.key === value || x.latin.toLowerCase() === value.toLowerCase());
  return o ? speciesLabel(o, locale) : value;
}

/** A stable key for a new species from its Latin name: "Bambusa vulgaris" -> "bambusa_vulgaris". */
export function speciesKey(latin: string): string {
  return latin.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}
