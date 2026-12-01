/** Forestry operations setup: the activity catalogue (units, sections, targets) and the nursery species list. */
import type { Locale } from "@eu/core/i18n";
import { OPS_LOCATIONS, OPS_SECTIONS, OPS_UNITS, SPECIES_GROUPS, type OpsActivity, type OpsSpecies } from "@eu/forestry";
import { titled } from "@/lib/meta";
import { fmtDate, fmtNum } from "@/lib/format";
import { Adder, ChoiceGroup, Chip, Field, Fields, FormFooter, Section, SubmitButton, Table } from "@/components/ui";
import { ModalEdit } from "@/components/modal-edit";
import { NoAccess } from "@/components/no-access";
import { activityName, Denied, loadOpsPage, OpsHeader, T, type SP } from "../shared";
import { saveActivityAction, saveSpeciesAction } from "../actions";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("forestry.ops.tab.setup");

type Act = OpsActivity & { id?: string };
type Spp = OpsSpecies & { id?: string };

export default async function OpsSetupPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: SP }) {
  const p = await loadOpsPage(params, searchParams);
  if ("denied" in p) return <Denied locale={p.denied} />;
  const { locale, data, week } = p;
  const L = T(locale);
  if (!p.can.setup) return <NoAccess locale={locale} reason={L("error.forbidden")} />;
  const n = (v: number | null, d = 2) => (v == null ? "—" : fmtNum(v, locale, d));
  return (
    <section className="module ops">
      <OpsHeader p={p} tab="setup" />
      <Section id="activities" title={L("setup.activities")} description={L("setup.activities_hint")} count={data.catalogue.activities.length} flush>
        <Table flush rows={data.catalogue.activities} rowKey={(a) => a.key} empty="" rowClass={(a) => (a.active ? undefined : "ops-off")} columns={[
          { key: "n", header: L("col.activity"), render: (a: Act) => <><strong>{activityName(a, a.key, locale)}</strong>{!a.active && <span className="pill">{L("setup.inactive")}</span>}{!a.id && <span className="muted small"> · {L("setup.default")}</span>}</> },
          { key: "s", header: L("setup.section"), render: (a: Act) => L(`section.${a.section}`) },
          { key: "u", header: L("setup.unit"), render: (a: Act) => L(`unit.${a.unit}`) },
          { key: "l", header: L("setup.location_label"), render: (a: Act) => L(`setup.location.${a.location}`) + (a.location === "plot" && a.plotStream ? ` (${L(`section.${a.plotStream}`)})` : "") },
          { key: "t", header: L("setup.weekly_target"), numeric: true, render: (a: Act) => <span title={a.targetBasis ?? undefined}>{n(a.weeklyTarget)}{a.targetBasis && <div className="muted small">{a.targetBasis}</div>}</span> },
          { key: "m", header: L("setup.md_target"), numeric: true, render: (a: Act) => n(a.mdPerHaTarget) },
          { key: "act", header: "", shrink: true, render: (a: Act) => <ModalEdit label={L("entries.edit")} close={L("cancel")}><ActivityForm locale={locale} week={week} a={a} /></ModalEdit> },
        ]} />
        <Adder label={L("setup.add_activity")} cancel={L("cancel")} resetKey={p.sp.ok}><ActivityForm locale={locale} week={week} /></Adder>
      </Section>

      <Section id="species" title={L("setup.species")} description={L("setup.species_hint")} count={data.catalogue.species.length} flush>
        <Table flush rows={data.catalogue.species} rowKey={(x) => x.key} empty="" rowClass={(x) => (x.active ? undefined : "ops-off")} columns={[
          { key: "n", header: L("setup.species_name"), render: (x: Spp) => <><em>{x.name}</em>{!x.active && <span className="pill">{L("setup.inactive")}</span>}</> },
          { key: "g", header: L("col.group"), render: (x: Spp) => L(`group.${x.speciesGroup}`) },
          { key: "b", header: L("col.baseline"), numeric: true, render: (x: Spp) => fmtNum(x.baseline, locale) },
          { key: "d", header: L("setup.baseline_as_of"), render: (x: Spp) => (x.baselineAsOf ? fmtDate(x.baselineAsOf, locale) : "—") },
          { key: "act", header: "", shrink: true, render: (x: Spp) => <ModalEdit label={L("entries.edit")} close={L("cancel")}><SpeciesForm locale={locale} week={week} x={x} /></ModalEdit> },
        ]} />
        <Adder label={L("setup.add_species")} cancel={L("cancel")} resetKey={p.sp.ok}><SpeciesForm locale={locale} week={week} /></Adder>
      </Section>
    </section>
  );
}

const Hidden = ({ locale, week }: { locale: string; week: string }) => <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="week" value={week} /><input type="hidden" name="tab" value="setup" /></>;

function ActivityForm({ locale, week, a }: { locale: Locale; week: string; a?: Act }) {
  const L = T(locale);
  return (
    <form action={saveActivityAction}>
      <Hidden locale={locale} week={week} />
      {a && <input type="hidden" name="key" value={a.key} />}
      <Fields>
        <Field label={L("setup.name_en")} span={6}><input name="nameEn" required maxLength={80} defaultValue={a?.nameEn ?? ""} /></Field>
        <Field label={L("setup.name_fr")} span={6}><input name="nameFr" maxLength={80} defaultValue={a?.nameFr ?? ""} /></Field>
        <Field label={L("setup.section")} span={4}><select name="section" defaultValue={a?.section ?? "nursery"}>{OPS_SECTIONS.map((k) => <option key={k} value={k}>{L(`section.${k}`)}</option>)}</select></Field>
        <Field label={L("setup.unit")} span={4}><select name="unit" defaultValue={a?.unit ?? "none"}>{OPS_UNITS.map((k) => <option key={k} value={k}>{L(`unit.${k}`)}</option>)}</select></Field>
        <Field label={L("setup.location_label")} span={4}><select name="location" defaultValue={a?.location ?? "text"}>{OPS_LOCATIONS.map((k) => <option key={k} value={k}>{L(`setup.location.${k}`)}</option>)}</select></Field>
        <Field label={L("setup.plot_stream")} span={4}><select name="plotStream" defaultValue={a?.plotStream ?? "bamboo"}><option value="bamboo">{L("section.bamboo")}</option><option value="miombo">{L("section.miombo")}</option></select></Field>
        <Field label={L("setup.weekly_target")} span={4} optional={L("optional")}><input name="weeklyTarget" inputMode="decimal" defaultValue={a?.weeklyTarget ?? ""} /></Field>
        <Field label={L("setup.md_target")} span={4} optional={L("optional")}><input name="mdPerHaTarget" inputMode="decimal" defaultValue={a?.mdPerHaTarget ?? ""} /></Field>
        <Field label={L("setup.target_basis")} span={8} optional={L("optional")}><input name="targetBasis" maxLength={120} defaultValue={a?.targetBasis ?? ""} /></Field>
        <Field label={L("setup.order")} span={4}><input name="sortOrder" inputMode="numeric" defaultValue={a?.sortOrder ?? ""} /></Field>
        <ChoiceGroup legend={L("setup.options")} span={8}>
          <Chip name="needsSpecies" value="yes" label={L("setup.needs_species")} defaultChecked={!!a?.needsSpecies} />
          <Chip name="asksMethod" value="yes" label={L("setup.asks_method")} defaultChecked={!!a?.asksMethod} />
          <Chip name="isWeeding" value="yes" label={L("setup.is_weeding")} defaultChecked={!!a?.isWeeding} />
        </ChoiceGroup>
        <Field label={L("setup.active")} span={4}><select name="active" defaultValue={a?.active === false ? "no" : "yes"}><option value="yes">{L("setup.active")}</option><option value="no">{L("setup.inactive")}</option></select></Field>
      </Fields>
      <FormFooter><SubmitButton icon="check" pending={L("saving")}>{L("save")}</SubmitButton></FormFooter>
    </form>
  );
}

function SpeciesForm({ locale, week, x }: { locale: Locale; week: string; x?: Spp }) {
  const L = T(locale);
  return (
    <form action={saveSpeciesAction}>
      <Hidden locale={locale} week={week} />
      {x && <input type="hidden" name="key" value={x.key} />}
      <Fields>
        <Field label={L("setup.species_name")} span={6}><input name="name" required maxLength={80} defaultValue={x?.name ?? ""} /></Field>
        <Field label={L("col.group")} span={6}><select name="speciesGroup" defaultValue={x?.speciesGroup ?? "indigenous"}>{SPECIES_GROUPS.map((k) => <option key={k} value={k}>{L(`group.${k}`)}</option>)}</select></Field>
        <Field label={L("col.baseline")} span={4}><input name="baseline" inputMode="numeric" pattern="[0-9]*" defaultValue={x?.baseline ?? 0} /></Field>
        <Field label={L("setup.baseline_as_of")} span={4} optional={L("optional")}><input type="date" name="baselineAsOf" defaultValue={x?.baselineAsOf ?? ""} /></Field>
        <Field label={L("setup.active")} span={4}><select name="active" defaultValue={x?.active === false ? "no" : "yes"}><option value="yes">{L("setup.active")}</option><option value="no">{L("setup.inactive")}</option></select></Field>
      </Fields>
      <FormFooter><SubmitButton icon="check" pending={L("saving")}>{L("save")}</SubmitButton></FormFooter>
    </form>
  );
}
