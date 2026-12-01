"use client";
/**
 * Log or edit one piece of work. The fields follow the activity: a plot picker for bamboo and miombo
 * work, a species picker for sowing, mechanical/chemical for weeding, and no quantity for labour-only work.
 */
import { useState } from "react";
import { Field, Fields, FormFooter, SubmitButton } from "@/components/ui";
import { saveEntryAction } from "../actions";

export interface FormActivity { key: string; name: string; section: string; sectionName: string; unit: string; unitName: string; location: string; plotStream: string | null; needsSpecies: boolean; asksMethod: boolean }
export interface FormEntry { id: string; workDate: string; activityKey: string; plotSiteId: string | null; locationText: string | null; speciesKey: string | null; quantity: number | null; workers: number | null; mandays: number | null; method: string | null; note: string | null; versions: string }

export function EntryForm({ activities, species, plots, entry, hidden, today, minDate, L }: {
  activities: FormActivity[];
  species: { key: string; name: string }[];
  plots: { siteId: string; code: string; stream: string }[];
  entry?: FormEntry;
  hidden: { locale: string; week: string };
  today: string;
  minDate: string;
  L: Record<string, string>;
}) {
  const [key, setKey] = useState(entry?.activityKey ?? "");
  const a = activities.find((x) => x.key === key);
  const sections = [...new Map(activities.map((x) => [x.section, x.sectionName])).entries()];
  const plotChoices = plots.filter((p) => !a?.plotStream || p.stream === a.plotStream);
  return (
    <form action={saveEntryAction} id={entry ? `edit-${entry.id}` : "entry-form"}>
      <input type="hidden" name="locale" value={hidden.locale} />
      <input type="hidden" name="week" value={hidden.week} />
      <input type="hidden" name="tab" value="entries" />
      {entry && <><input type="hidden" name="id" value={entry.id} /><input type="hidden" name="versions" value={entry.versions} /></>}
      <Fields>
        <Field label={L.date} span={4}>
          <input type="date" name="workDate" required max={today} min={minDate} defaultValue={entry?.workDate ?? today} />
        </Field>
        <Field label={L.activity} span={8}>
          <select name="activityKey" required value={key} onChange={(e) => setKey(e.target.value)}>
            <option value="" disabled>{L.choose}</option>
            {sections.map(([s, name]) => (
              <optgroup key={s} label={name}>
                {activities.filter((x) => x.section === s).map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        {a?.location === "plot" && (
          <Field label={L.plot} span={4} hint={plotChoices.length ? undefined : L.noPlots}>
            <select name="plotSiteId" required defaultValue={entry?.plotSiteId ?? ""}>
              <option value="" disabled>{L.choosePlot}</option>
              {plotChoices.map((p) => <option key={p.siteId} value={p.siteId}>{p.code}</option>)}
            </select>
          </Field>
        )}
        {a && a.location !== "plot" && a.location !== "none" && (
          <Field label={L.where} span={4} optional={L.optional}>
            <input name="locationText" maxLength={120} defaultValue={entry?.locationText ?? (a.location === "nursery" ? "Nursery" : "")} />
          </Field>
        )}
        {a?.needsSpecies && (
          <Field label={L.species} span={4} optional={L.optional}>
            <select name="speciesKey" defaultValue={entry?.speciesKey ?? ""}>
              <option value="">{L.chooseSpecies}</option>
              {species.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </select>
          </Field>
        )}
        {a && a.unit !== "none" && (
          <Field label={`${L.quantity} (${a.unitName})`} span={4} hint={L.quantityHint}>
            <input name="quantity" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" defaultValue={entry?.quantity ?? ""} />
          </Field>
        )}
        {a?.asksMethod && (
          <Field label={L.method} span={4}>
            <select name="method" defaultValue={entry?.method ?? "mechanical"}>
              <option value="mechanical">{L.mechanical}</option>
              <option value="chemical">{L.chemical}</option>
            </select>
          </Field>
        )}
        <Field label={L.workers} span={4}>
          <input name="workers" inputMode="numeric" pattern="[0-9]+" defaultValue={entry?.workers ?? ""} />
        </Field>
        <Field label={L.mandays} span={4} hint={L.mandaysHint} optional={L.optional}>
          <input name="mandays" inputMode="decimal" pattern="[0-9]+([.,][05])?" defaultValue={entry?.mandays ?? ""} />
        </Field>
        <Field label={L.note} span={12} optional={L.optional}>
          <input name="note" maxLength={1000} defaultValue={entry?.note ?? ""} />
        </Field>
      </Fields>
      <FormFooter><SubmitButton icon="check" pending={L.saving}>{L.save}</SubmitButton></FormFooter>
    </form>
  );
}
