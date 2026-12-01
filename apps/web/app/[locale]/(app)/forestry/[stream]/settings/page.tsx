import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isLocale, t, type Locale } from "@eu/core/i18n";
import { fa, sampleCount, speciesLabel, type ForestryStream } from "@eu/forestry";
import { loadSettings } from "@eu/forestry/server";
import { currentPrincipal } from "@/lib/session";
import { db } from "@/lib/http";
import { permissions } from "@/lib/registry";
import { fmtNum } from "@/lib/format";
import { NoAccess } from "@/components/no-access";
import { Icon } from "@/components/icons";
import { Field, Fields, FormFooter, Notice, PageHeader, Section, SubmitButton } from "@/components/ui";
import { titled } from "@/lib/meta";
import { saveForestrySettingsAction } from "./actions";

export const dynamic = "force-dynamic";
export const generateMetadata = titled(async (l, p) => t(l, "forestry.set.title", { stream: t(l, `forestry.${p.stream === "miombo" ? "miombo" : "bamboo"}`) }));

/** Blank rows offered for new species (no script needed: fill one in and save). */
const BLANK_ROWS = 2;

/**
 * Stream settings: the one place the species list and the monitoring sample rule are edited
 * (Roshan, 1 Dec 2026). Every form, table, map and dashboard reads the species list from here.
 */
export default async function ForestrySettingsPage({ params, searchParams }: {
  params: Promise<{ locale: string; stream: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { locale: l, stream } = await params;
  if (!isLocale(l) || (stream !== "bamboo" && stream !== "miombo")) notFound();
  const locale: Locale = l;
  const s = stream as ForestryStream;
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  const fo = (k: string, v?: Record<string, string | number>) => t(locale, `forestry.${k}`, v);
  if (!permissions.can(me.user, fa(s, "settings.write"), { stream: s })) return <NoAccess locale={locale} reason={fo("set.forbidden")} />;
  const f = (k: string) => t(locale, `ui.form.${k}`);
  const sp = await searchParams;
  const settings = await loadSettings(db(), s);
  const rows = [...settings.speciesList.map((x) => ({ ...x, isNew: false })), ...Array.from({ length: BLANK_ROWS }, () => ({ key: "", latin: "", en: "", fr: "", isNew: true }))];
  const examples = [2, 12, 13, 40].map((ha) => fo("set.example", { ha: fmtNum(ha, locale), n: sampleCount(ha, settings) })).join(" · ");
  const err = sp.error === "invalid" ? fo("set.invalid") : sp.error === "species_duplicate" ? fo("set.duplicate") : sp.error === "forbidden" ? fo("set.forbidden") : sp.error ? fo("detail.err", { reason: sp.error }) : null;

  return (
    <section className="module" data-stream={s}>
      <Link className="back-link" href={`/${locale}/forestry/${s}`}><Icon name="back" size={16} />{fo(s)}</Link>
      <PageHeader icon={<Icon name={s === "bamboo" ? "bamboo" : "tree"} size={24} />} eyebrow={fo(s)} title={fo("set.title", { stream: fo(s) })} subtitle={fo("set.intro")} />
      {sp.ok === "saved" && <Notice tone="success">{fo("set.saved")}</Notice>}
      {err && <Notice tone="error">{err}</Notice>}
      <form action={saveForestrySettingsAction}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="stream" value={s} />
        <input type="hidden" name="rows" value={rows.length} />
        <Section id="species" icon="bamboo" title={fo("set.species")} description={fo("set.species_hint")}>
          {rows.map((x, i) => (
            <div key={i} className="species-row">
              <input type="hidden" name={`key:${i}`} value={x.key} />
              <Fields>
                <Field span={4} label={fo("set.latin")} optional={x.isNew ? f("optional") : undefined}><input name={`latin:${i}`} maxLength={120} defaultValue={x.latin} required={!x.isNew} /></Field>
                <Field span={3} label={fo("set.en")} optional={f("optional")}><input name={`en:${i}`} maxLength={80} defaultValue={x.en ?? ""} /></Field>
                <Field span={3} label={fo("set.fr")} optional={f("optional")}><input name={`fr:${i}`} maxLength={80} defaultValue={x.fr ?? ""} /></Field>
                {!x.isNew
                  ? <div className="fld s2 fld-bare"><span /><label className="check-row"><input type="checkbox" name={`remove:${i}`} value="yes" /><span>{fo("set.remove")}</span></label><span /></div>
                  : <div className="fld s2 fld-bare" aria-hidden />}
              </Fields>
              {!x.isNew && <p className="muted small species-shown">{fo("set.shown_as")}: <em>{speciesLabel(x, locale)}</em></p>}
            </div>
          ))}
          <p className="muted small" style={{ marginBottom: 0 }}>{fo("set.in_use")}</p>
        </Section>
        <Section id="sampling" icon="search" title={fo("set.sampling")} description={fo("set.sampling_hint")}>
          <Fields>
            <Field span={3} label={fo("set.ha_per_point")}><input name="haPerSamplePoint" required inputMode="decimal" defaultValue={fmtNum(settings.haPerSamplePoint, locale, 2).replace(/[.,]00$/, "")} /></Field>
            <Field span={3} label={fo("set.min_points")}><input name="minSamplesPerPlot" required inputMode="numeric" pattern="[0-9 ]*" defaultValue={settings.minSamplesPerPlot} /></Field>
            <Field span={3} label={fo("set.max_points")}><input name="maxSamplesPerPlot" required inputMode="numeric" pattern="[0-9 ]*" defaultValue={settings.maxSamplesPerPlot} /></Field>
            <Field span={3} label={fo("set.radius")}><input name="sampleRadiusM" required inputMode="decimal" defaultValue={settings.sampleRadiusM} /></Field>
          </Fields>
          <p className="muted small" style={{ marginBottom: 0 }}>{fo("set.examples", { list: examples })}</p>
        </Section>
        <FormFooter><SubmitButton icon="check" pending={f("saving")}>{fo("set.save")}</SubmitButton></FormFooter>
      </form>
    </section>
  );
}
