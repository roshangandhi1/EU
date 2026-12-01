import { redirect } from "next/navigation";
import { isLocale, t } from "@eu/core/i18n";
import { currentPrincipal } from "@/lib/session";
import { permissions } from "@/lib/registry";
import { demoSiteIds, demoStatus } from "@/lib/demo";
import { entities } from "@/lib/registry";
import { canPurge, removedDemoSites } from "@/lib/site-purge";
import { ArchiveNotice, purgeLabels } from "@/components/archived";
import { PurgeSite } from "@/components/delete-site";
import { db } from "@/lib/http";
import { ConfirmButton, Notice, PageHeader } from "@/components/ui";
import { NoAccess } from "@/components/no-access";
import { titled } from "@/lib/meta";
import { Icon } from "@/components/icons";
import { demoAction } from "../../demo-actions";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("ui.demo.title");

export default async function DemoPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ demo?: string; purged?: string; n?: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  if (!permissions.can(me.user, "sites.manage", { stream: "platform" })) return <NoAccess locale={locale} />;
  const sp = await searchParams;
  const flash = sp.demo;
  const demo = await demoStatus(db());
  const removed = (await removedDemoSites(db(), entities, await demoSiteIds(db()))).filter((s) => canPurge(permissions, me.user, s.stream));
  const pl = purgeLabels(locale);
  return (
    <div data-stream="platform">
      <PageHeader icon={<Icon name="database" size={24} />} title={t(locale, "ui.demo.title")} subtitle={t(locale, "ui.demo.intro")} />
      <ArchiveNotice locale={locale} sp={sp} />
      {flash && <Notice tone={flash === "failed" ? "error" : "success"}>{t(locale, `admin.demo_${flash === "loaded" || flash === "removed" ? flash : "failed"}`)}</Notice>}
      <div className="card" style={{ maxWidth: 760 }}>
        <p>{t(locale, demo.loaded ? "admin.demoLoadedIntro" : "admin.demoIntro", { count: demo.sites.length })}</p>
        {demo.loaded && (
          <ul className="demo-sites">
            {demo.sites.map((s) => <li key={s.id}><span className="pill">{t(locale, `ui.streams.${s.stream}`)}</span> {s.name}</li>)}
          </ul>
        )}
        <form action={demoAction}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="action" value={demo.loaded ? "remove" : "load"} />
          <ConfirmButton
            text={t(locale, demo.loaded ? "admin.demoRemove" : "admin.demoLoad")}
            label={t(locale, demo.loaded ? "admin.demoRemove" : "admin.demoLoad")}
            icon={demo.loaded ? "logout" : "sparkle"}
            variant={demo.loaded ? "danger" : "primary"}
            small={false}
            confirm={t(locale, demo.loaded ? "ui.demo.confirmRemove" : "ui.demo.confirmLoad", { count: demo.sites.length })}
            yes={t(locale, demo.loaded ? "ui.demo.yesRemove" : "ui.demo.yesLoad")}
            no={t(locale, "ui.form.cancel")}
          />
        </form>
      </div>
      {removed.length > 0 && (
        <div className="card" style={{ maxWidth: 760, marginTop: 16 }} id="removed-demo">
          <h2>{t(locale, "ui.purge.demoTitle")}</h2>
          <p className="muted">{t(locale, "ui.purge.demoIntro")}</p>
          {removed.length > 1 && (
            <p><PurgeSite siteId="__all_removed_demo__" name="DEMO" locale={locale} back={`/${locale}/admin/demo`}
              labels={{ ...pl, action: t(locale, "ui.purge.demoAll"), title: t(locale, "ui.purge.demoAllTitle", { count: removed.length }), erases: t(locale, "ui.purge.demoAllErases") }} /></p>
          )}
          <ul className="purge-list">
            {removed.map((s) => (
              <li key={s.id}>
                <span><span className="pill">{t(locale, `ui.streams.${s.stream}`)}</span> {s.name}</span>
                <PurgeSite siteId={s.id} name={s.name} locale={locale} back={`/${locale}/admin/demo`} labels={pl} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
