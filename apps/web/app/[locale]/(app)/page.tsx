import Link from "next/link";
import { redirect } from "next/navigation";
import { isLocale, t, type Locale } from "@eu/core/i18n";
import { currentPrincipal } from "@/lib/session";
import { cdf, fmtDay, fmtPct, loadAttention, type AttentionItem, type Stream } from "@/lib/attention";
import { Icon } from "@/components/icons";
import { titled } from "@/lib/meta";
import s from "./overview.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("ui.nav.overview");

const STREAM_ICON: Record<Stream, string> = { schools: "school", boreholes: "drop", bamboo: "bamboo", miombo: "tree", forestry: "clipboard", eu: "coins" };
const STREAM_COLOR: Record<Stream, string> = {
  schools: "var(--accent-schools)", boreholes: "var(--accent-boreholes)", bamboo: "var(--accent-bamboo)", miombo: "var(--accent-miombo)", forestry: "var(--gc-green)", eu: "var(--eu-blue)",
};
const SHOWN = 8;

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: l } = await params;
  if (!isLocale(l)) return null;
  const locale: Locale = l;
  const me = await currentPrincipal();
  if (!me) redirect(`/${locale}/login`);
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `act.${k}`, v);
  const A = await loadAttention(me, locale);
  const a = A.access;
  const b = `/${locale}`;
  const nf = (n: number, d = 0) => n.toLocaleString(locale === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: d });
  const eur = (n: number) => n.toLocaleString(locale === "fr" ? "fr-FR" : "en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const first = me.name.split(/\s+/)[0] ?? me.name;
  const counts = (["critical", "warning", "info"] as const).map((k) => [k, A.items.filter((i) => i.severity === k).length] as const).filter(([, n]) => n > 0);
  const nothing = !A.schools && !A.boreholes && A.forestry.length === 0 && !A.ops && !A.trigger;

  const item = (x: AttentionItem) => (
    <li key={x.id}>
      <div className={s.row}>
        <span className={`${s.stripe} ${s[`s-${x.severity}`]}`} aria-hidden />
        <span className={s.ic} style={{ background: STREAM_COLOR[x.stream] }} aria-hidden><Icon name={STREAM_ICON[x.stream]} size={17} /></span>
        <div className={s.rowText}>
          <div className={s.place}><span className={`${s.pill} ${s[`p-${x.severity}`]}`}>{T(`sev.${x.severity}`)}</span> {x.place}</div>
          <div className={s.title}>{x.title}</div>
          {x.detail && <div className={s.detail}>{x.detail}</div>}
          {x.links && x.links.length > 1 && <div className={s.links}>{x.links.map((k) => <Link key={k.href + k.label} href={k.href}>{k.label}</Link>)}</div>}
        </div>
        <Link className={`btn sm ${x.severity === "critical" ? "" : "secondary"}`} href={x.href}>{A.canAct ? x.action : T("btn.open")}</Link>
      </div>
    </li>
  );

  return (
    <div className={s.page}>
      <div className={s.head}>
        <div>
          <h1>{T("greeting", { name: first })}</h1>
          <p>{T("asOf", { time: A.now.time })}</p>
        </div>
        <div className={s.headLinks}>
          {a.dashboard && <Link href={`${b}/dashboard`} className="btn secondary sm"><Icon name="chart" size={16} />{T("eu.dashboard")}</Link>}
          {a.opsMap && <Link href={`${b}/operations-map`} className="btn secondary sm"><Icon name="map" size={16} />{T("map")}</Link>}
        </div>
      </div>

      {nothing ? (
        <div className="empty-state"><p>{t(locale, "ui.home.noAccess")}</p></div>
      ) : (
        <section className={s.card} aria-labelledby="att-h">
          <div className={s.cardHead}>
            <h2 id="att-h">{T("attention")}</h2>
            <div className={s.counts}>{counts.map(([k, n]) => <span key={k} className={`${s.pill} ${s[`p-${k}`]}`}>{T(`count.${k}`, { n })}</span>)}</div>
          </div>
          {A.items.length === 0 ? (
            <p className={s.clear}><Icon name="check" size={18} />{T("allClear")}</p>
          ) : (
            <>
              <p className={s.intro}>{T("attentionIntro")}</p>
              <ul className={s.att}>{A.items.slice(0, SHOWN).map(item)}</ul>
              {A.items.length > SHOWN && (
                <details className={s.more}>
                  <summary>{T("more", { n: A.items.length - SHOWN })}</summary>
                  <ul className={s.att}>{A.items.slice(SHOWN).map(item)}</ul>
                </details>
              )}
            </>
          )}
        </section>
      )}

      {A.schools && A.schools.length > 0 && (
        <section className={s.card} aria-labelledby="sch-h">
          <div className={s.cardHead}>
            <h2 id="sch-h"><span className={s.ic} style={{ background: STREAM_COLOR.schools }} aria-hidden><Icon name="school" size={17} /></span>{T("sch.title")}</h2>
            <Link href={`${b}/schools`}>{T("sch.open_school")}</Link>
          </div>
          <div className={s.tw}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>{T("sch.col.school")}</th><th className={s.r}>{T("sch.col.pupils")}</th><th>{T("sch.col.registers")}</th>
                  <th>{T("sch.col.attendance")}</th><th>{T("sch.col.fees")}</th><th className={s.r}>{T("sch.col.arrears")}</th><th className={s.r}>{T("sch.col.chronic")}</th>
                </tr>
              </thead>
              <tbody>
                {A.schools.map((r) => {
                  const regBad = r.registersExpected > 0 && r.registersTaken < r.registersExpected;
                  return (
                    <tr key={r.siteId}>
                      <td><Link className={s.cellLink} href={r.href}>{r.name}</Link></td>
                      <td className={`${s.r} ${s.num}`}>{nf(r.pupils)}</td>
                      <td>
                        <Link className={`${s.cellLink} ${regBad ? s["t-red"] : ""}`} href={`${r.href}/attendance${r.dueDay ? `?date=${r.dueDay}` : ""}`}>
                          {r.dueDay ? T("sch.reg_of", { n: r.registersTaken, total: r.registersExpected }) : "–"}
                          {r.dueDay && (r.shiftsDue.length > 1 && r.dueDays.morning !== r.dueDays.afternoon
                            ? r.shiftsDue.map((sh) => <span key={sh} className={s.sub}>{T("sch.shift_day", { shift: T(`sch.shift.${sh}`), date: fmtDay(r.dueDays[sh]!, locale) })}</span>)
                            : <span className={s.sub}>{T("sch.reg_day", { date: fmtDay(r.dueDay, locale) })}</span>)}
                          {r.today && <span className={s.sub}>{T("sch.today_so_far", { n: r.today.taken, total: r.today.expected })}</span>}
                        </Link>
                      </td>
                      <td>
                        <Link className={s.cellLink} href={`${r.href}/attendance${r.dueDay ? `?date=${r.dueDay}` : ""}`}>
                          <span className={`${s.num} ${s[`t-${r.band === "none" ? "muted" : r.band}`]}`}><b>{r.attendancePct === null ? T("sch.none") : `${Math.round(r.attendancePct)}%`}</b></span>
                          {r.attendancePct !== null && <span className={s.bar} style={{ display: "block", marginTop: 4 }} aria-hidden><i className={s[`f-${r.band}`]} style={{ width: `${Math.min(100, r.attendancePct)}%` }} /><b style={{ left: "90%" }} /></span>}
                        </Link>
                      </td>
                      <td>
                        <Link className={s.cellLink} href={`${r.href}/fees`}>
                          {r.fees.pct === null ? <span className={s["t-muted"]}>{T("sch.fees_none")}</span> : <b className={s.num}>{fmtPct(r.fees.pct)}</b>}
                          {r.fees.pct !== null && <span className={s.sub}>{cdf(r.fees.collected, locale)} / {cdf(r.fees.due, locale)}</span>}
                          {r.fees.monthly.due > 0 && r.fees.oneOff.due > 0 && (
                            <span className={s.sub}>{T("sch.monthly")} {fmtPct((r.fees.monthly.collected / r.fees.monthly.due) * 100)} · {T("sch.one_off")} {fmtPct((r.fees.oneOff.collected / r.fees.oneOff.due) * 100)}</span>
                          )}
                        </Link>
                      </td>
                      <td className={`${s.r} ${s.num}`}><Link className={s.cellLink} href={`${r.href}/fees#arrears`}>{nf(r.arrearsPupils)}<span className={s.sub}>{cdf(r.overdue, locale)}</span></Link></td>
                      <td className={`${s.r} ${s.num}`}>{nf(r.chronic)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {A.schools.map((r) => (
            <div className={s.schM} key={r.siteId}>
              <h3><Link href={r.href}>{r.name}</Link> <span className={s.sub} style={{ display: "inline" }}>· {nf(r.pupils)} {T("sch.col.pupils").toLowerCase()}</span></h3>
              <dl>
                <div><dt>{T("sch.col.registers")}{r.dueDay ? ` (${fmtDay(r.dueDay, locale)})` : ""}</dt><dd className={r.registersTaken < r.registersExpected ? s["t-red"] : undefined}><Link className={s.cellLink} href={`${r.href}/attendance${r.dueDay ? `?date=${r.dueDay}` : ""}`}>{r.dueDay ? T("sch.reg_of", { n: r.registersTaken, total: r.registersExpected }) : "–"}</Link></dd></div>
                <div><dt>{T("sch.col.attendance")}</dt><dd className={s[`t-${r.band === "none" ? "muted" : r.band}`]}>{r.attendancePct === null ? "–" : `${Math.round(r.attendancePct)}%`}</dd></div>
                <div><dt>{T("sch.col.fees")}</dt><dd><Link className={s.cellLink} href={`${r.href}/fees`}>{r.fees.pct === null ? "–" : fmtPct(r.fees.pct)}</Link></dd></div>
                <div><dt>{T("sch.col.arrears")}</dt><dd><Link className={s.cellLink} href={`${r.href}/fees#arrears`}>{nf(r.arrearsPupils)}</Link></dd></div>
              </dl>
            </div>
          ))}
        </section>
      )}

      <div className={s.grid2}>
        {A.boreholes && (
          <section className={s.card} aria-labelledby="bh-h">
            <div className={s.cardHead}>
              <h2 id="bh-h"><span className={s.ic} style={{ background: STREAM_COLOR.boreholes }} aria-hidden><Icon name="drop" size={17} /></span>{T("bh.title")}</h2>
              <Link href={`${b}/boreholes/tickets`}>{T("bh.open_tickets")}</Link>
            </div>
            <div className={s.tiles}>
              <Link className={`${s.tile} ${s.ok}`} href={`${b}/boreholes`}><div className={s.k}>{T("bh.working")}</div><div className={s.v}>{nf(A.boreholes.working)}</div><div className={s.h}>{T("bh.of", { n: A.boreholes.total })}</div></Link>
              <Link className={`${s.tile} ${A.boreholes.down > 0 ? s.bad : ""}`} href={`${b}/boreholes/tickets`}><div className={s.k}>{T("bh.down_tile")}</div><div className={s.v}>{nf(A.boreholes.down)}</div>{A.boreholes.downNoTicket > 0 && <div className={s.h}>{T("bh.no_ticket_tile")}: {A.boreholes.downNoTicket}</div>}</Link>
              <Link className={`${s.tile} ${A.boreholes.ticketsOverdue > 0 ? s.warn : ""}`} href={`${b}/boreholes/tickets`}><div className={s.k}>{T("bh.tickets_late")}</div><div className={s.v}>{nf(A.boreholes.ticketsOverdue)}</div></Link>
              <Link className={`${s.tile} ${A.boreholes.visitOverdue > 0 ? s.warn : ""}`} href={`${b}/boreholes`}><div className={s.k}>{T("bh.visit_tile")}</div><div className={s.v}>{nf(A.boreholes.visitOverdue)}</div></Link>
              <Link className={`${s.tile} ${A.boreholes.maintenanceOverdue > 0 ? s.warn : ""}`} href={`${b}/boreholes`}><div className={s.k}>{T("bh.mt_tile")}</div><div className={s.v}>{nf(A.boreholes.maintenanceOverdue)}</div></Link>
            </div>
          </section>
        )}

        {A.forestry.map((f) => (
          <section className={s.card} key={f.stream} aria-labelledby={`${f.stream}-h`}>
            <div className={s.cardHead}>
              <h2 id={`${f.stream}-h`}><span className={s.ic} style={{ background: STREAM_COLOR[f.stream] }} aria-hidden><Icon name={STREAM_ICON[f.stream]} size={17} /></span>{T(`stream.${f.stream}`)}</h2>
              <Link href={`${b}/forestry/${f.stream}`}>{T("fo.open", { stream: T(`stream.${f.stream}`) })}</Link>
            </div>
            <div className={s.tiles}>
              <Link className={s.tile} href={`${b}/forestry/${f.stream}`}><div className={s.k}>{T("fo.plots")}</div><div className={s.v}>{nf(f.plots)}</div></Link>
              <Link className={`${s.tile} ${s.ok}`} href={`${b}/forestry/${f.stream}`}><div className={s.k}>{T("fo.planted")}</div><div className={s.v}>{nf(f.planted)}</div></Link>
              <Link className={`${s.tile} ${f.plantedNoRecord > 0 ? s.warn : ""}`} href={`${b}/forestry/${f.stream}`}><div className={s.k}>{T("fo.no_record_tile")}</div><div className={s.v}>{nf(f.plantedNoRecord)}</div></Link>
              <Link className={`${s.tile} ${f.survivalOverdue > 0 ? s.bad : f.survivalDue > 0 ? s.warn : ""}`} href={`${b}/forestry/${f.stream}`}><div className={s.k}>{T("fo.survival_tile")}</div><div className={s.v}>{nf(f.survivalDue + f.survivalOverdue)}</div></Link>
            </div>
            <p className={s.subhead}>{T("fo.soon")}</p>
            {f.survivalSoon.length === 0 ? <p className={s.foot} style={{ marginTop: 4 }}>{T("fo.nothing_soon")}</p> : (
              <ul className={s.list}>{f.survivalSoon.slice(0, 5).map((x) => <li key={x.code + x.months}><Link href={x.href}>{T("fo.soon_item", { code: x.code, m: x.months, date: fmtDay(x.dueOn, locale) })}</Link></li>)}</ul>
            )}
          </section>
        ))}

        {A.ops && (
          <section className={s.card} aria-labelledby="ops-h">
            <div className={s.cardHead}>
              <h2 id="ops-h"><span className={s.ic} style={{ background: STREAM_COLOR.forestry }} aria-hidden><Icon name="clipboard" size={17} /></span>{T("ops.title")}</h2>
              <Link href={`${b}/forestry/operations`}>{T("ops.open")}</Link>
            </div>
            <ul className={s.list} style={{ marginTop: 0 }}>
              {[...A.ops].reverse().map((w) => (
                <li key={w.week}>
                  <Link href={w.href}>{T("ops.week", { week: fmtDay(w.week, locale) })}</Link>
                  <span className={s.num}>{T("ops.entries", { n: w.entries })}</span>
                  <span className={`${s.pill} ${s[w.status === "signed_off" ? "p-good" : w.status === "submitted" ? "p-info" : "p-warning"]}`}>{T(`ops.status.${w.status}`)}</span>
                </li>
              ))}
            </ul>
            <p className={s.foot}>{T("ops.submit_rule")} {T("ops.sign_rule")}</p>
          </section>
        )}
      </div>

      {A.trigger && (() => {
        const g = A.trigger;
        const pct = (x: number) => `${Math.round(x * 100)}%`;
        const date = fmtDay(g.triggerOn, locale);
        return (
          <section className={s.card} aria-labelledby="eu-h">
            <div className={s.cardHead}>
              <h2 id="eu-h"><span className={s.ic} style={{ background: STREAM_COLOR.eu }} aria-hidden><Icon name="coins" size={17} /></span>{T("eu.title", { n: g.periodN })}</h2>
              {g.editHref && <Link href={g.editHref}>{T("eu.edit")}</Link>}
            </div>
            <p className={s.intro}>{T("eu.intro", { share: pct(g.share), start: fmtDay(g.startsOn, locale), date })}</p>
            <div className={s.trig}>
              <div><div className={s.k} style={{ fontSize: 12, color: "var(--muted)" }}>{T("eu.achieved")}</div><div className={s.big}>{eur(g.achieved)}</div></div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{T("eu.trigger", { share: pct(g.share), total: eur(g.total) })}</div>
                <div className={s.big}>{eur(g.trigger)}</div>
              </div>
            </div>
            <div className={`${s.bar} ${s.trigbar}`} aria-hidden><i className={s["f-eu"]} style={{ width: `${Math.min(100, g.progress * 100)}%` }} /><b style={{ left: `${Math.min(100, g.timeShare * 100)}%` }} /></div>
            <div className={s.legend}>
              <span>{g.reached ? T("eu.reached") : T("eu.to_go", { amount: eur(Math.max(0, g.trigger - g.achieved)) })} ({pct(g.progress)})</span>
              <span>▍{T("eu.pace", { time: pct(g.timeShare), date })}</span>
            </div>
            <div className={s.euRows}>
              {g.rows.map((r) => {
                const tone = r.state === "done" || r.state === "on_pace" ? "good" : r.state === "behind" ? "red" : "muted";
                return (
                  <div className={s.euRow} key={r.code}>
                    <div>
                      <b>{r.code}</b> {r.name}
                      <div><span className={`${s.src} ${r.live ? s.srcLive : s.srcManual}`}>{r.live ? T("eu.live") : r.asAt ? T("eu.manual", { date: fmtDay(r.asAt, locale) }) : T("eu.manual_none")}</span></div>
                    </div>
                    <span className={s.bar} aria-hidden><i className={s[tone === "red" ? "f-red" : tone === "good" ? "f-good" : "f-amber"]} style={{ width: `${r.planned > 0 ? Math.min(100, (r.achieved / r.planned) * 100) : 100}%` }} />{r.state !== "lump" && r.state !== "done" && <b style={{ left: `${Math.min(100, r.expected * 100)}%` }} />}</span>
                    <div className={s.r}>
                      <b className={s.num}>{nf(r.achieved, 2)} / {nf(r.planned, 2)}</b> <span className={s["t-muted"]}>{r.unit}</span>
                      <div className={s[`t-${tone}`]} style={{ fontSize: 12.5 }}>{T(`eu.state.${r.state}`, { date })}</div>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className={s.foot}>{T("eu.seasonal")}</p>
          </section>
        );
      })()}
    </div>
  );
}
