"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Field, Fields, FormFooter, Notice } from "@/components/ui";
import { decodeCsv, problemsCsv } from "@/lib/csv-text";
import { commitFeeImport, previewFeeImport, type FeePreview } from "./actions";

/** Rows saved per server call (FEE_IMPORT_CHUNK on the server). */
const CHUNK = 50;

type L = Record<string, any>;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

type Step = "choose" | "preview" | "saving" | "done";
type Filter = "all" | "problems" | "ready";
interface Outcome { imported: number; already: number; notImported: { cells: string[]; reason: string }[]; failed?: string }

/**
 * Import past payments or exemptions from a CSV: choose the file, check every row (pupil found by
 * name and class, never guessed), then save in chunks. Rows that fail can be downloaded with the reason.
 */
export function FeeImportWizard({ kind, locale, siteId, base, codes, items, l }: {
  kind: "payments" | "exemptions"; locale: string; siteId: string; base: string; codes: string[]; items: { id: string; label: string }[]; l: L;
}) {
  const k = l[kind] as L;
  const [step, setStep] = useState<Step>("choose");
  const [file, setFile] = useState<File | null>(null);
  const [covers, setCovers] = useState("recurring");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<FeePreview | null>(null);
  const [anyway, setAnyway] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [progress, setProgress] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const importKey = useRef("");

  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setError(""); setPreview(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) { setError(l.notCsv); return; }
      const { text } = decodeCsv(bytes);
      const p = await previewFeeImport({ locale, siteId, kind, text, defaultCovers: covers, defaultReason: reason });
      if (p.error) { setError(p.error); return; }
      importKey.current = crypto.randomUUID();
      setAnyway(new Set());
      setFilter(p.rows.some((r) => r.status !== "ready") ? "problems" : "all");
      setPreview(p);
      setStep("preview");
    } catch {
      setError(l.readError);
    } finally {
      setBusy(false);
    }
  }

  const toSave = useMemo(() => (preview?.rows ?? []).filter((r) => (r.payment || r.exemption) && (r.status === "ready" || (r.status === "duplicate" && anyway.has(r.line)))), [preview, anyway]);

  async function run() {
    if (!preview) return;
    setStep("saving"); setProgress(0);
    const out: Outcome = { imported: 0, already: 0, notImported: [] };
    const byLine = new Map(preview.rows.map((r) => [r.line, r]));
    for (const r of preview.rows) {
      if (r.status === "error") out.notImported.push({ cells: r.cells, reason: r.problems.join(" ") });
      else if (r.status === "duplicate" && !anyway.has(r.line)) out.notImported.push({ cells: r.cells, reason: r.notes.join(" ") });
    }
    for (let i = 0; i < toSave.length; i += CHUNK) {
      const chunk = toSave.slice(i, i + CHUNK);
      let res;
      try {
        res = await commitFeeImport({ locale, siteId, kind, importKey: importKey.current, rows: chunk.map((r) => ({ line: r.line, payment: r.payment, exemption: r.exemption })) });
      } catch {
        res = { error: l.readError, imported: 0, already: 0, skipped: [] };
      }
      out.imported += res.imported; out.already += res.already;
      for (const s of res.skipped) out.notImported.push({ cells: byLine.get(s.line)?.cells ?? [], reason: s.reason });
      if (res.error) {
        out.failed = res.error;
        for (const r of toSave.slice(i)) out.notImported.push({ cells: r.cells, reason: res.error });
        break;
      }
      setProgress(Math.min(toSave.length, i + chunk.length));
    }
    setOutcome(out);
    setStep("done");
  }

  function downloadProblems() {
    if (!preview || !outcome) return;
    const csv = problemsCsv(preview.headers, outcome.notImported, preview.delimiter, l.reasonHeader);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = (file?.name.replace(/\.[^.]+$/, "") || kind) + (locale === "fr" ? "-non-importes.csv" : "-not-imported.csv");
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const reset = () => { setStep("choose"); setPreview(null); setOutcome(null); setFile(null); setError(""); };
  const spin = <span className="spinner" aria-hidden />;

  if (step === "done" && outcome) {
    const n = outcome.imported + outcome.already;
    return (
      <section className="fsec" role="status" aria-live="polite">
        <header className="fsec-head">
          <span className="fsec-icon" aria-hidden><Icon name={outcome.failed ? "alert" : "check"} size={19} /></span>
          <div className="fsec-titles">
            <h2>{n === 0 ? k.doneNone : fill(k.done, { n })}</h2>
            {outcome.notImported.length > 0 && <p>{fill(l.notImported, { n: outcome.notImported.length })}</p>}
          </div>
        </header>
        <div className="fsec-body">
          {outcome.failed && <div className="notice-tight"><Notice tone="error">{fill(l.failed, { reason: outcome.failed, n })}</Notice></div>}
          <FormFooter>
            {outcome.notImported.length > 0 && <button type="button" className="btn secondary" onClick={downloadProblems}><Icon name="download" size={17} />{l.downloadProblems}</button>}
            <button type="button" className="btn secondary" onClick={reset}><Icon name="upload" size={17} />{l.again}</button>
            <Link className="btn" href={kind === "payments" ? `${base}#pay` : `${base.replace(/\/fees$/, "")}/setup#exemptions`}><Icon name="receipt" size={17} />{k.toList}</Link>
          </FormFooter>
        </div>
      </section>
    );
  }

  if (step === "saving") {
    const n = toSave.length;
    return (
      <section className="fsec" role="status" aria-live="polite">
        <header className="fsec-head">
          <span className="fsec-icon" aria-hidden>{spin}</span>
          <div className="fsec-titles"><h2>{fill(l.saving, { done: progress, n })}</h2><p>{l.savingKeep}</p></div>
        </header>
        <div className="fsec-body">
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={n} aria-valuenow={progress}><span style={{ width: `${n ? (progress / n) * 100 : 0}%` }} /></div>
        </div>
      </section>
    );
  }

  if (step === "preview" && preview) {
    const counts = { ready: 0, duplicate: 0, error: 0 };
    for (const r of preview.rows) counts[r.status]++;
    const noted = preview.rows.filter((r) => r.status === "ready" && r.notes.length).length;
    const shown = preview.rows.filter((r) => (filter === "all" ? true : filter === "ready" ? r.status === "ready" : r.status !== "ready" || r.notes.length > 0));
    const n = toSave.length;
    return (
      <section className="fsec step flush pimport">
        <header className="fsec-head">
          <span className="step-n" aria-hidden>2</span>
          <div className="fsec-titles"><h2>{l.step2}</h2><p>{file?.name}</p></div>
          <div className="fsec-actions pimport-sum">
            <span className="pill good">{fill(l.summaryReady, { n: counts.ready })}</span>
            {noted > 0 && <span className="pill info">{fill(l.summaryNoted, { n: noted })}</span>}
            {counts.duplicate > 0 && <span className="pill warn">{fill(l.summaryDupes, { n: counts.duplicate })}</span>}
            {counts.error > 0 && <span className="pill bad">{fill(l.summaryErrors, { n: counts.error })}</span>}
          </div>
        </header>
        <div className="fsec-body">
          {(preview.ignored.length > 0 || preview.tooMany) && (
            <div className="notice-tight"><Notice tone="info">{[preview.tooMany && l.tooMany, preview.ignored.length > 0 && fill(l.ignored, { cols: preview.ignored.join(", ") })].filter(Boolean).join(" ")}</Notice></div>
          )}
          {counts.error > 0 && <div className="notice-tight"><Notice tone="error">{l.errorsSkip}</Notice></div>}
          {counts.duplicate > 0 && <div className="notice-tight"><Notice tone="warning">{l.dupesSkip}</Notice></div>}
          <div className="seg pimport-filter" role="group">
            {(["all", "problems", "ready"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === "all" ? l.showAll : f === "problems" ? l.showProblems : l.showReady}
                <span className="seg-n">{f === "all" ? preview.rows.length : f === "ready" ? counts.ready : counts.duplicate + counts.error + noted}</span>
              </button>
            ))}
          </div>
          <div className="table-scroll">
            <table className="grid pimport-table">
              <thead><tr><th className="num">{l.line}</th><th>{l.pupil}</th><th>{l.class}</th><th>{k.what}</th><th>{l.check}</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.line} className={`pi-${r.status}`}>
                    <td className="num muted">{r.line}</td>
                    <td><strong>{r.name || <span className="muted">—</span>}</strong></td>
                    <td>{r.classText || <span className="muted">—</span>}</td>
                    <td className="small">{r.what || <span className="muted">—</span>}</td>
                    <td className="pi-check">
                      {r.status === "ready" && <span className="pill good"><Icon name="check" size={13} />{l.ok}</span>}
                      {r.status === "error" && <ul className="pi-problems">{r.problems.map((p) => <li key={p}><Icon name="alert" size={14} />{p}</li>)}</ul>}
                      {r.notes.length > 0 && <ul className="pi-notes">{r.notes.map((p) => <li key={p}><Icon name="info" size={14} />{p}</li>)}</ul>}
                      {r.status === "duplicate" && (
                        <label className="check-row pi-anyway">
                          <input type="checkbox" checked={anyway.has(r.line)} onChange={(e) => { const s = new Set(anyway); if (e.target.checked) s.add(r.line); else s.delete(r.line); setAnyway(s); }} />
                          <span>{l.importAnyway}</span>
                        </label>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="savebar pimport-bar">
            <button type="button" className="btn secondary" onClick={() => { setStep("choose"); setFile(null); }}><Icon name="back" size={16} />{l.other}</button>
            <button type="button" className="btn" disabled={n === 0} onClick={run}><Icon name="check" size={17} />{n === 0 ? l.nothing : fill(k.importN, { n })}</button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <h2 className="bulk-title">{k.title}</h2>
      <p className="muted bulk-intro">{k.intro}</p>
      <section className="fsec step">
        <header className="fsec-head">
          <span className="step-n" aria-hidden>1</span>
          <div className="fsec-titles"><h2>{l.step1}</h2><p>{k.templateHint}</p></div>
        </header>
        <div className="fsec-body">
          <div className="pimport-templates">
            <a className="btn secondary" href={`${base}/import/template?kind=${kind}&lang=fr`} download><Icon name="download" size={17} />{l.templateFr}</a>
            <a className="btn secondary" href={`${base}/import/template?kind=${kind}&lang=en`} download><Icon name="download" size={17} />{l.templateEn}</a>
          </div>
          <ul className="pimport-tips">
            <li>{k.required}</li>
            {[k.tip1, k.tip2].filter(Boolean).map((t: string) => <li key={t}>{t}</li>)}
            <li>{l.saveAs}</li>
          </ul>
          <div className="pimport-codes">
            {codes.length ? <><span className="muted small">{l.classCodes}</span> {codes.map((c) => <code key={c}>{c}</code>)}</> : <span className="muted small">{l.noClasses}</span>}
          </div>
          <form onSubmit={check}>
            <Fields>
              <Field span={12} label={l.file} hint={l.fileHint}>
                <input type="file" required accept=".csv,.txt,text/csv,text/plain" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(""); }} />
              </Field>
              {kind === "exemptions" && <>
                <Field span={6} label={l.covers} hint={l.coversHint}>
                  <select value={covers} onChange={(e) => setCovers(e.target.value)}>
                    <option value="recurring">{l.recurringFees}</option>
                    <option value="all">{l.allFees}</option>
                    {items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                  </select>
                </Field>
                <Field span={6} label={l.defaultReason} hint={l.defaultReasonHint}>
                  <input value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} />
                </Field>
              </>}
            </Fields>
            {error && <div className="notice-tight"><Notice tone="error">{error}</Notice></div>}
            <FormFooter>
              <button className="btn" disabled={!file || busy}>{busy ? spin : <Icon name="search" size={17} />}{busy ? l.checking : l.checkFile}</button>
            </FormFooter>
          </form>
        </div>
      </section>
    </>
  );
}
