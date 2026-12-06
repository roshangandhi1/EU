"use server";
import { revalidatePath } from "next/cache";
import { can, firstRejection, push, schoolFor, signedIn, today, tr as trFor } from "@/lib/schools";
import { errorText } from "../../../text";
import { buildFeeImport, FEE_IMPORT_CHUNK, planFeeImport, readFeeFile, type FeeImportKind, type PlannedFeeRow } from "@/lib/fee-import";

type Tr = ReturnType<typeof trFor>;

/** One sentence for a row problem or warning code ("pupilOtherClass:3A", "feeUnknown:Monthly · Oct 2026"). */
function codeText(ns: "err" | "warn", code: string, tr: Tr, row: { classText: string }): string {
  const i = code.indexOf(":");
  const k = i < 0 ? code : code.slice(0, i);
  const detail = i < 0 ? "" : code.slice(i + 1);
  return tr(`fimport.${ns}.${k}`, { value: row.classText, detail });
}

export interface FeePreviewRow {
  line: number;
  cells: string[];
  status: PlannedFeeRow["status"];
  problems: string[];
  notes: string[];
  name: string;
  classText: string;
  /** What will be saved, in words: "03/11/2026 · 10 000 FC · reçu 57" or "Frais mensuels · 100 %". */
  what: string;
  payment?: PlannedFeeRow["payment"];
  exemption?: PlannedFeeRow["exemption"];
}

export interface FeePreview {
  error?: string;
  headers: string[];
  delimiter: string;
  ignored: string[];
  tooMany: boolean;
  rows: FeePreviewRow[];
}

const allowed = (me: Awaited<ReturnType<typeof signedIn>>["me"], kind: FeeImportKind, siteId: string) =>
  can(me, "payment.import", siteId) && (kind === "payments" ? can(me, "payment.write", siteId) : can(me, "school.configure", siteId));

/** Reads the file and checks every row against the school. Nothing is saved. */
export async function previewFeeImport(input: { locale: string; siteId: string; kind: FeeImportKind; text: string; defaultCovers: string; defaultReason: string }): Promise<FeePreview> {
  const { me, locale } = await signedIn(input.locale);
  const tr = trFor(locale);
  const kind: FeeImportKind = input.kind === "exemptions" ? "exemptions" : "payments";
  const empty: FeePreview = { headers: [], delimiter: ";", ignored: [], tooMany: false, rows: [] };
  if (!allowed(me, kind, input.siteId)) return { ...empty, error: errorText("forbidden", tr) };
  const d = await schoolFor(me, input.siteId);
  const file = readFeeFile(input.text, kind);
  const base = { ...empty, headers: file.headers, delimiter: file.delimiter, ignored: file.ignored, tooMany: file.tooMany };
  if (file.headers.length === 0) return { ...base, error: tr("fimport.noHeader") };
  if (file.missing.length) return { ...base, error: tr("fimport.missing", { fields: file.missing.map((f) => tr(`fimport.field.${f}`)).join(", ") }) };
  if (file.rows.length === 0) return { ...base, error: tr("fimport.noRows") };
  const plan = planFeeImport(d, file, kind, { today: today(), defaultCovers: input.defaultCovers, defaultReason: input.defaultReason });
  const fc = (n: number) => `${n.toLocaleString("fr-FR").replace(/ | /g, " ")} FC`;
  const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const itemName = new Map(d.feeItems.map((i) => [i.id, i.name]));
  const rows = plan.map((r): FeePreviewRow => {
    let what = "";
    if (r.payment) {
      const rc = r.payment.receiptText ?? (r.payment.receiptNumber !== null ? String(r.payment.receiptNumber) : "");
      what = [dmy(r.payment.paidOn), fc(r.payment.amount), rc ? tr("fimport.receiptNo", { n: rc }) : "", r.payment.feeItemIds.map((id) => itemName.get(id)).join(", ")].filter(Boolean).join(" · ");
    } else if (r.exemption) {
      const target = r.exemption.feeItemId ? itemName.get(r.exemption.feeItemId) ?? "" : r.exemption.appliesTo === "recurring" ? tr("fimport.recurringFees") : tr("feeGrid.allFees");
      what = `${target} · ${r.exemption.kind === "full" ? "100 %" : `${r.exemption.value} %`} · ${r.exemption.reason}`;
    }
    return {
      line: r.line, cells: r.cells, status: r.status, name: r.name, classText: r.classText, what, payment: r.payment, exemption: r.exemption,
      problems: r.errors.map((e) => codeText("err", e, tr, r)),
      notes: r.warnings.map((w) => codeText("warn", w, tr, r)),
    };
  });
  return { ...base, rows };
}

export interface FeeCommitResult { error?: string; imported: number; already: number; skipped: { line: number; reason: string }[] }

/** Saves one chunk of previewed rows. Each row is checked again on the server. */
export async function commitFeeImport(input: { locale: string; siteId: string; kind: FeeImportKind; importKey: string; rows: Pick<PlannedFeeRow, "line" | "payment" | "exemption">[] }): Promise<FeeCommitResult> {
  const { me, locale } = await signedIn(input.locale);
  const tr = trFor(locale);
  const kind: FeeImportKind = input.kind === "exemptions" ? "exemptions" : "payments";
  const out: FeeCommitResult = { imported: 0, already: 0, skipped: [] };
  if (!allowed(me, kind, input.siteId)) return { ...out, error: errorText("forbidden", tr) };
  if (!/^[0-9a-f-]{36}$/i.test(input.importKey) || input.rows.length > FEE_IMPORT_CHUNK) return { ...out, error: errorText("invalid", tr) };
  const d = await schoolFor(me, input.siteId);
  const { muts, lines, already, skipped } = buildFeeImport(d, input.siteId, input.importKey, kind, input.rows);
  out.already = already;
  for (const s of skipped) out.skipped.push({ line: s.line, reason: errorText(s.error, tr) });
  if (muts.length) {
    const res = await push(me, muts);
    revalidatePath(`/${locale}/schools/${input.siteId}`, "layout");
    lines.forEach((line, i) => {
      const bad = firstRejection(res.slice(i, i + 1));
      if (bad) out.skipped.push({ line, reason: errorText(bad, tr) });
      else out.imported++;
    });
  }
  return out;
}
