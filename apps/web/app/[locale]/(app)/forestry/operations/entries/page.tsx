/** Forestry operations: the week's work log, with logging, editing and deleting. */
import Link from "next/link";
import { addDays, isPlotRecordActivity, OPS_SECTIONS, weekStartOf } from "@eu/forestry";
import type { EntryRow } from "@eu/forestry/server";
import { titled } from "@/lib/meta";
import { todayDrc } from "@/lib/dates";
import { fmtNum } from "@/lib/format";
import { Adder, ConfirmButton, Section, Table } from "@/components/ui";
import { ModalEdit } from "@/components/modal-edit";
import { activityName, dayLabel, Denied, loadOpsPage, OpsHeader, plantingHref, qty, T, withWeek, type SP } from "../shared";
import { deleteEntryAction } from "../actions";
import { EntryForm, type FormActivity, type FormEntry } from "./entry-form";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("forestry.ops.tab.entries");

export default async function OpsEntriesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ week?: string; ok?: string; error?: string; section?: string; edit?: string }> }) {
  const p = await loadOpsPage(params, searchParams as SP);
  if ("denied" in p) return <Denied locale={p.denied} />;
  const { locale, data, week, base, can } = p;
  const sp = await searchParams;
  const L = T(locale);
  const acts = new Map(data.catalogue.activities.map((a) => [a.key, a]));
  const spp = new Map(data.catalogue.species.map((x) => [x.key, x.name]));
  const plotCode = new Map(data.plots.map((x) => [x.siteId, x.code]));
  const section = OPS_SECTIONS.find((x) => x === sp.section);
  const rows = data.entries.filter((e) => !section || acts.get(e.activityKey)?.section === section);
  const today = todayDrc();
  const canEdit = can.write;

  const formActivities: FormActivity[] = data.catalogue.activities.filter((a) => a.active && !isPlotRecordActivity(a.key)).map((a) => ({
    key: a.key, name: activityName(a, a.key, locale), section: a.section, sectionName: L(`section.${a.section}`), unit: a.unit, unitName: L(`unit.${a.unit}`),
    location: a.location, plotStream: a.plotStream ?? null, needsSpecies: a.needsSpecies, asksMethod: a.asksMethod,
  }));
  const labels = {
    date: L("col.date"), activity: L("col.activity"), plot: L("col.plot"), where: L("col.where"), species: L("col.species"), quantity: L("col.quantity"),
    workers: L("col.workers"), mandays: L("col.mandays"), method: L("col.method"), note: L("col.note"), choose: L("entries.choose"), choosePlot: L("entries.choose_plot"),
    chooseSpecies: L("entries.choose_species"), noPlots: L("entries.no_plots"), quantityHint: L("entries.quantity_hint"), mandaysHint: L("entries.mandays_hint"),
    mechanical: L("method.mechanical"), chemical: L("method.chemical"), optional: L("optional"), save: L("save"), saving: L("saving"),
  };
  const formProps = {
    activities: formActivities, species: data.catalogue.species.filter((x) => x.active).map((x) => ({ key: x.key, name: x.name })), plots: data.plots,
    hidden: { locale, week }, today: week === weekStartOf(today) ? today : addDays(week, 6), minDate: week, L: labels,
  };
  const asForm = (e: EntryRow): FormEntry => ({
    id: e.id!, workDate: e.workDate, activityKey: e.activityKey, plotSiteId: e.plotSiteId ?? null, locationText: e.locationText ?? null, speciesKey: e.speciesKey ?? null,
    quantity: e.quantity ?? null, workers: e.workers ?? null, mandays: e.mandays ?? null, method: e.method ?? null, note: e.note ?? null, versions: JSON.stringify(e.fieldVersions),
  });
  const editing = canEdit && sp.edit ? data.entries.find((e) => e.id === sp.edit && !plantingHref(e, data.plots, locale)) : undefined;

  return (
    <section className="module ops">
      <OpsHeader p={p} tab="entries" />
      {editing && (
        <Section id="edit" title={L("entries.edit")} icon="pencil">
          <EntryForm {...formProps} entry={asForm(editing)} />
        </Section>
      )}
      <Section id="log" title={L("tab.entries")} count={rows.length} flush
        actions={
          <div className="seg ops-seg">
            <Link className={`btn sm ${section ? "ghost" : ""}`} href={withWeek(`${base}/entries`, week)}>{L("entries.all_sections")}</Link>
            {OPS_SECTIONS.filter((x) => data.entries.some((e) => acts.get(e.activityKey)?.section === x)).map((x) => (
              <Link key={x} className={`btn sm ${section === x ? "" : "ghost"}`} href={withWeek(`${base}/entries`, week, { section: x })}>{L(`section.${x}`)}</Link>
            ))}
          </div>
        }>
        <Table flush rows={rows} rowKey={(e) => e.id!} empty={L("entries.empty")} emptyHint={L("entries.empty_hint")} emptyIcon="clipboard" columns={[
          { key: "d", header: L("col.date"), render: (e) => <span className="nowrap">{dayLabel(e.workDate, locale)}</span> },
          { key: "a", header: L("col.activity"), render: (e) => <><strong>{activityName(acts.get(e.activityKey), e.activityKey, locale)}</strong>{plantingHref(e, data.plots, locale) && <> <span className="pill info">{L("entries.from_plot")}</span></>}{e.note && <div className="muted small">{e.note}</div>}</> },
          { key: "w", header: L("col.where"), render: (e) => (e.plotSiteId ? <span className="pill">{plotCode.get(e.plotSiteId) ?? "?"}</span> : e.locationText ?? "—") },
          { key: "s", header: L("col.species"), render: (e) => (e.speciesKey ? <em>{spp.get(e.speciesKey) ?? e.speciesKey}</em> : acts.get(e.activityKey)?.needsSpecies ? <span className="pill warn">{L("missing")}</span> : "—") },
          { key: "q", header: L("col.quantity"), numeric: true, render: (e) => qty(e.quantity, acts.get(e.activityKey)?.unit ?? "none", locale) },
          { key: "m", header: L("col.mandays"), numeric: true, render: (e) => (e.mandays ?? e.workers) == null ? <span className="pill warn">{L("missing")}</span> : fmtNum(e.mandays ?? e.workers ?? 0, locale, 1) },
          { key: "x", header: L("col.method"), render: (e) => (e.method ? L(`method.${e.method}`) : "—") },
          { key: "b", header: L("col.by"), render: (e) => <span className="muted small nowrap">{p.names.get(e.createdBy) ?? "—"}</span> },
          ...(canEdit ? [{ key: "act", header: "", shrink: true, render: (e: EntryRow) => plantingHref(e, data.plots, locale) ? (
            <Link className="btn sm ghost nowrap" href={plantingHref(e, data.plots, locale)!}>{L("entries.open_plot")}</Link>
          ) : (
            <span className="row-tools">
              <ModalEdit label={L("entries.edit")} close={L("cancel")}>
                <EntryForm {...formProps} entry={asForm(e)} />
              </ModalEdit>
              {can.void && (
                <form action={deleteEntryAction}>
                  <input type="hidden" name="locale" value={locale} /><input type="hidden" name="week" value={week} /><input type="hidden" name="tab" value="entries" /><input type="hidden" name="id" value={e.id} />
                  <ConfirmButton label={L("entries.delete")} confirm={L("entries.delete_confirm")} yes={L("entries.delete")} no={L("cancel")} />
                </form>
              )}
            </span>
          ) }] : []),
        ]} />
        {canEdit && (
          <Adder label={L("entries.add")} cancel={L("cancel")} resetKey={sp.ok} defaultOpen={data.entries.length === 0}>
            <EntryForm {...formProps} />
          </Adder>
        )}
        {canEdit && <p className="muted small ops-note">{L("entries.planting_hint")}</p>}
      </Section>
    </section>
  );
}
