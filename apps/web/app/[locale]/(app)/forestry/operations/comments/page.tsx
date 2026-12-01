/** Forestry operations: the week's written comments (highlights, challenges, logistics, priorities). */
import { NARRATIVE_KEYS } from "@eu/forestry";
import { titled } from "@/lib/meta";
import { Field, Fields, FormFooter, Section, SubmitButton } from "@/components/ui";
import { Denied, loadOpsPage, OpsHeader, T, type SP } from "../shared";
import { saveNarrativeAction } from "../actions";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("forestry.ops.tab.narrative");

export default async function OpsCommentsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: SP }) {
  const p = await loadOpsPage(params, searchParams);
  if ("denied" in p) return <Denied locale={p.denied} />;
  const { locale, data, week, can } = p;
  const L = T(locale);
  const n = data.week.narrative;
  const editable = can.write && data.week.status !== "signed_off";
  return (
    <section className="module ops">
      <OpsHeader p={p} tab="comments" />
      <Section id="narrative" title={L("tab.narrative")} icon="list">
        {editable ? (
          <form action={saveNarrativeAction}>
            <input type="hidden" name="locale" value={locale} /><input type="hidden" name="week" value={week} /><input type="hidden" name="tab" value="comments" />
            <Fields>
              {NARRATIVE_KEYS.map((k) => (
                <Field key={k} label={L(`narrative.${k}`)} span={k === "other" ? 12 : 6} optional={L("optional")}>
                  <textarea name={k} rows={5} maxLength={4000} defaultValue={n[k] ?? ""} />
                </Field>
              ))}
            </Fields>
            <FormFooter><SubmitButton icon="check" pending={L("saving")}>{L("narrative.save")}</SubmitButton></FormFooter>
          </form>
        ) : NARRATIVE_KEYS.some((k) => n[k]) ? (
          <div className="ops-narr">
            {NARRATIVE_KEYS.filter((k) => n[k]).map((k) => (
              <div key={k}><h3>{L(`narrative.${k}`)}</h3><ul>{(n[k] ?? "").split("\n").filter(Boolean).map((line, i) => <li key={i}>{line}</li>)}</ul></div>
            ))}
          </div>
        ) : <p className="muted">{L("narrative.empty")}</p>}
      </Section>
    </section>
  );
}
