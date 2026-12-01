import { ROLES, type Stream } from "@eu/core";
import { t } from "@eu/core/i18n";
import { Icon } from "@/components/icons";
import { NoAccess } from "@/components/no-access";
import { Notice, PageHeader } from "@/components/ui";
import { Section, FormFooter } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/form";
import { adminAccess } from "@/lib/access";
import { getSetting, loadSettings } from "@/lib/app-settings";
import { SEARCH_DEFAULT, SEARCH_FIELDS } from "@/lib/schools-settings";
import { titled } from "@/lib/meta";
import { permissions } from "@/lib/registry";
import { savePermissionsAction, saveSchoolsOptionsAction } from "./actions";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("settings.title");

const STREAM_ORDER: Stream[] = ["platform", "schools", "boreholes", "bamboo", "miombo"];

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale, allowed } = await adminAccess((await params).locale, "platform.admin");
  if (!allowed) return <NoAccess locale={locale} />;
  const sp = await searchParams;
  await loadSettings(true);
  const s = (k: string) => t(locale, `settings.${k}`);
  const all = permissions.configurable();
  const groups = STREAM_ORDER.map((stream) => ({ stream, rows: all.filter((a) => a.stream === stream) })).filter((g) => g.rows.length > 0);
  const search = await getSetting(SEARCH_FIELDS, SEARCH_DEFAULT);
  const sc = (k: string) => t(locale, `schools.fb.${k}`);
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

  return (
    <section>
      <PageHeader icon={<Icon name="shield" size={24} />} title={s("title")} subtitle={s("intro")} />
      {sp.ok === "saved" && <Notice tone="success">{s("saved")}</Notice>}
      {sp.ok === "reset" && <Notice tone="success">{s("resetDone")}</Notice>}
      <form action={savePermissionsAction}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="actions" value={all.map((a) => a.name).join(",")} />
        {groups.map((g) => (
          <Section key={g.stream} icon="shield" title={`${s("perms")} · ${s(`streams.${g.stream}`)}`} description={g.stream === groups[0]?.stream ? s("permsIntro") : undefined} flush>
            <div className="perm-scroll">
              <table className="grid perm-grid">
                <thead>
                  <tr>
                    <th>{s("permission")}</th>
                    {ROLES.map((r) => <th key={r} className="center">{t(locale, `ui.roles.${r}`)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((a) => (
                    <tr key={a.name}>
                      <td>
                        <strong>{a.label ? a.label[locale] : a.name}</strong>
                        <div className="muted small">{same(a.roles, a.defaults) ? s("isDefault") : <span className="pill info">{s("changed")}</span>}</div>
                      </td>
                      {ROLES.map((r) => (
                        <td key={r} className="center">
                          <input type="checkbox" name={`p:${a.name}`} value={r} defaultChecked={a.roles.includes(r)} aria-label={`${a.label ? a.label[locale] : a.name} – ${t(locale, `ui.roles.${r}`)}`} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        ))}
        <FormFooter note={s("fixedNote")}>
          <SubmitButton variant="secondary" name="reset" value="1">{s("reset")}</SubmitButton>
          <SubmitButton icon="check">{s("save")}</SubmitButton>
        </FormFooter>
      </form>
      <form action={saveSchoolsOptionsAction} id="schools-options">
        <input type="hidden" name="locale" value={locale} />
        <Section icon="school" title={s("schoolsOptions")}>
          <fieldset className="opt-set">
            <legend>{sc("searchFields")}</legend>
            <label className="check-row"><input type="checkbox" name="search_name" defaultChecked={search.name} /> <span>{sc("searchName")}</span></label>
            <label className="check-row"><input type="checkbox" name="search_class" defaultChecked={search.class} /> <span>{sc("searchClass")}</span></label>
            <label className="check-row"><input type="checkbox" name="search_perm" defaultChecked={search.perm} /> <span>{sc("searchPerm")}</span></label>
          </fieldset>
          <FormFooter><SubmitButton small icon="check">{s("saveOptions")}</SubmitButton></FormFooter>
        </Section>
      </form>
    </section>
  );
}
