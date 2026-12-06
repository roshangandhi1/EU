/**
 * Bulk import of past fee payments and of exemptions, from a spreadsheet saved as CSV (Aidan,
 * 6 Dec 2026: schools kept these in Google Sheets before the app). Pure functions: reading the
 * file, finding each row's pupil (name + class, never guessed), and building the sync mutations.
 *
 * Payments are recorded with `imported: true`: the paper receipt is kept exactly as written, may
 * repeat (old books were numbered per section) and is not checked against receipt books. New
 * payments typed in the app stay unique.
 */
import { currentYear, insertMutation, parseReceipt, payment as paymentSchema, exemption as exemptionSchema, type SchoolData } from "@eu/schools";
import type { Mutation } from "@eu/sync";
import { detectDelimiter, headerKey, matchClass, parseCsv, readDate, rowId } from "./pupil-import";

export { decodeCsv, problemsCsv } from "./csv-text";

export type FeeImportKind = "payments" | "exemptions";

/** Rows saved per server call. */
export const FEE_IMPORT_CHUNK = 50;
export const MAX_FEE_ROWS = 5000;

const FIELDS = {
  payments: ["lastName", "postName", "firstName", "class", "receipt", "paidOn", "amount", "items", "notes"],
  exemptions: ["lastName", "postName", "firstName", "class", "reason", "covers", "percent", "notes"],
} as const;
export type FeeField = (typeof FIELDS)["payments"][number] | (typeof FIELDS)["exemptions"][number];

export const REQUIRED: Record<FeeImportKind, readonly FeeField[]> = {
  payments: ["lastName", "firstName", "class", "paidOn", "amount"],
  exemptions: ["lastName", "firstName", "class"],
};

export const FEE_TEMPLATE_HEADERS: Record<FeeImportKind, Record<"en" | "fr", Partial<Record<FeeField, string>>>> = {
  payments: {
    fr: { lastName: "NOM", postName: "Post-nom", firstName: "Prénom", class: "Classe", receipt: "N° de reçu papier", paidOn: "Date de paiement", amount: "Montant (FC)", items: "Frais payés", notes: "Remarques" },
    en: { lastName: "SURNAME", postName: "Post-name", firstName: "First name", class: "Class", receipt: "Paper receipt no.", paidOn: "Date paid", amount: "Amount (FC)", items: "Fee items", notes: "Notes" },
  },
  exemptions: {
    fr: { lastName: "NOM", postName: "Post-nom", firstName: "Prénom", class: "Classe", reason: "Exonération", covers: "Frais concernés", percent: "Pourcentage", notes: "Remarques" },
    en: { lastName: "SURNAME", postName: "Post-name", firstName: "First name", class: "Class", reason: "Exemption", covers: "Applies to", percent: "Percent", notes: "Notes" },
  },
};

const ALIASES: Record<FeeField, string[]> = {
  lastName: ["nom", "surname", "lastname", "familyname", "nomdefamille"],
  postName: ["postnom", "postname", "middlename"],
  firstName: ["prenom", "firstname", "givenname", "prenoms"],
  class: ["classe", "class", "grade"],
  receipt: ["noderecupapier", "nderecupapier", "nderecu", "noderecu", "recu", "numerodurecu", "paperreceiptno", "paperreceipt", "receiptno", "receipt", "receiptnumber", "norecu", "nrecu"],
  paidOn: ["datedepaiement", "datepaiement", "date", "payele", "datepaid", "paidon", "paymentdate"],
  amount: ["montant", "montantfc", "amount", "amountfc", "somme"],
  items: ["fraispayes", "frais", "fees", "feeitems", "items", "fraisconcernespaiement"],
  notes: ["remarques", "remarque", "notes", "note", "observations", "commentaire"],
  reason: ["exoneration", "exemption", "motif", "raison", "reason"],
  covers: ["fraisconcernes", "appliesto", "covers", "surlesfrais"],
  percent: ["pourcentage", "percent", "percentage", "pct"],
};

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
/** Name for matching: no accents, letters and digits only, single spaces. */
const nameKey = (s: string) => plain(s).replace(/[^a-z0-9]+/g, " ").trim();

export interface FeeFileRow {
  line: number;
  cells: string[];
  get: (f: FeeField) => string;
}

export interface FeeFile {
  delimiter: ";" | "," | "\t";
  headers: string[];
  ignored: string[];
  missing: FeeField[];
  rows: FeeFileRow[];
  tooMany: boolean;
}

/** Headers (FR or EN, the usual variants), then one row per line. */
export function readFeeFile(text: string, kind: FeeImportKind): FeeFile {
  const delimiter = detectDelimiter(text);
  const all = parseCsv(text, delimiter);
  const known = new Map<string, FeeField>(FIELDS[kind].flatMap((f) => ALIASES[f].map((a) => [a, f] as const)));
  const hIdx = all.findIndex((r, i) => i < 5 && r.cells.filter((c) => known.has(headerKey(c))).length >= 2);
  const headers = hIdx >= 0 ? all[hIdx]!.cells : [];
  const columns: Partial<Record<FeeField, number>> = {};
  const ignored: string[] = [];
  headers.forEach((h, i) => {
    const f = known.get(headerKey(h));
    if (f && columns[f] === undefined) columns[f] = i;
    else if (h.trim()) ignored.push(h);
  });
  const missing = hIdx < 0 ? [] : REQUIRED[kind].filter((f) => columns[f] === undefined);
  const body = hIdx < 0 ? [] : all.slice(hIdx + 1);
  const col = (f: FeeField) => columns[f];
  // Template example rows (surname EXEMPLE / EXAMPLE) are left out.
  const isExample = (cells: string[]) => col("lastName") !== undefined && /^(exemple|example)$/i.test((cells[col("lastName")!] ?? "").trim());
  const rows = body.filter((r) => !isExample(r.cells)).slice(0, MAX_FEE_ROWS).map((r) => ({
    line: r.line,
    cells: r.cells,
    get: (f: FeeField) => (columns[f] === undefined ? "" : (r.cells[columns[f]!] ?? "").trim()),
  }));
  return { delimiter, headers, ignored, missing, rows, tooMany: body.length > MAX_FEE_ROWS };
}

type Data = Pick<SchoolData, "years" | "classes" | "students" | "enrolments" | "feeItems" | "payments" | "exemptions">;
type ClassLike = Parameters<typeof matchClass>[1][number];

export interface PupilMatch { studentId: string; classId: string; level: number; yearId: string }

/**
 * The pupil a row names: surname, post-name and first name, in the class given, among this year's
 * enrolments. Never guessed: an unknown or ambiguous name is an error, and a pupil found only in
 * another class is reported with that class.
 */
export function findPupil(d: Data, row: { lastName: string; postName: string; firstName: string; classText: string }, yearId: string):
  | { ok: PupilMatch }
  | { error: "classUnknown" | "classAmbiguous" | "pupilUnknown" | "pupilAmbiguous" | "pupilOtherClass"; detail?: string } {
  const m = matchClass(row.classText, d.classes as ClassLike[], yearId);
  if ("error" in m) return { error: m.error };
  const students = new Map(d.students.filter((s) => !s.voidedAt).map((s) => [s.id, s]));
  const enrolled = d.enrolments.filter((e) => !e.voidedAt && e.academicYearId === yearId && students.has(e.studentId));
  const want = { last: nameKey(row.lastName), post: nameKey(row.postName), first: nameKey(row.firstName) };
  const tokens = (...xs: string[]) => xs.join(" ").split(" ").filter(Boolean).sort().join(" ");
  const wantTokens = tokens(want.last, want.post, want.first);
  const tries: ((s: { lastName: string; postName?: string | null; firstName: string }) => boolean)[] = [
    (s) => nameKey(s.lastName) === want.last && nameKey(s.postName ?? "") === want.post && nameKey(s.firstName) === want.first,
    (s) => nameKey(s.lastName) === want.last && nameKey(s.firstName) === want.first && (!want.post || !nameKey(s.postName ?? "")),
    (s) => tokens(nameKey(s.lastName), nameKey(s.postName ?? ""), nameKey(s.firstName)) === wantTokens,
  ];
  const inClass = enrolled.filter((e) => e.classId === m.id);
  for (const fits of tries) {
    const hits = [...new Set(inClass.filter((e) => fits(students.get(e.studentId)!)).map((e) => e.studentId))];
    if (hits.length === 1) {
      const e = inClass.find((x) => x.studentId === hits[0])!;
      const cls = d.classes.find((c) => c.id === e.classId)!;
      return { ok: { studentId: e.studentId, classId: e.classId, level: cls.level, yearId } };
    }
    if (hits.length > 1) return { error: "pupilAmbiguous" };
  }
  // Not in that class: say where an exact namesake is, but do not take them.
  const elsewhere = enrolled.filter((e) => tries[0]!(students.get(e.studentId)!));
  if (elsewhere.length) {
    const c = d.classes.find((x) => x.id === elsewhere[0]!.classId);
    return { error: "pupilOtherClass", detail: c ? (c.code?.trim() || `${c.level}${c.section}`) : "" };
  }
  return { error: "pupilUnknown" };
}

/** "Monthly · Oct 2026 (10 000 FC); Monthly · Nov 2026 (10 000 FC)" -> ["Monthly · Oct 2026", "Monthly · Nov 2026"]. */
export function feeNames(cell: string): string[] {
  return cell.split(/[;|\n]/).map((x) => x.replace(/\([^)]*\)\s*$/, "").trim()).filter(Boolean);
}

/** Whole francs as typed: "10000", "10 000", "10.000", "10,000 FC". Null when not a whole positive amount. */
export function readAmount(raw: string): number | null {
  const s = raw.replace(/\s|FC|CDF|fc/g, "").replace(/[.,](?=\d{3}(\D|$))/g, "");
  return /^\d+$/.test(s) && Number(s) > 0 ? Number(s) : null;
}

export interface PlannedFeeRow {
  line: number;
  cells: string[];
  status: "ready" | "duplicate" | "error";
  /** Problem codes (fimport.err.<code>), sometimes "code:detail". */
  errors: string[];
  /** Saved anyway, but worth knowing (fimport.warn.<code>:detail). */
  warnings: string[];
  name: string;
  classText: string;
  payment?: { studentId: string; paidOn: string; amount: number; receiptNumber: number | null; receiptText: string | null; feeItemIds: string[] };
  exemption?: { studentId: string; feeItemId: string | null; appliesTo: "recurring" | null; kind: "full" | "percent"; value: number; reason: string };
}

export interface FeePlanOptions {
  today: string;
  /** Exemptions: what an exemption covers when the row says nothing ("recurring", "all", or a fee item id). */
  defaultCovers?: string;
  /** Exemptions: the reason when the row has none. */
  defaultReason?: string;
}

const COVERS_RECURRING = ["mensuel", "mensuels", "fraismensuels", "monthly", "monthlyfees", "recurring", "recurrent", "recurrents", "fraisrecurrents", "minerval mensuel"];
const COVERS_ALL = ["tout", "tous", "touslesfrais", "all", "allfees", "everything"];

const display = (r: FeeFileRow) => [r.get("lastName").toUpperCase(), r.get("postName"), r.get("firstName")].filter(Boolean).join(" ");

/** Checks every row against the school. Nothing is saved. */
export function planFeeImport(d: Data, file: FeeFile, kind: FeeImportKind, o: FeePlanOptions): PlannedFeeRow[] {
  const year = currentYear(d, o.today);
  const seen = new Set<string>();
  return file.rows.map((r): PlannedFeeRow => {
    const base = { line: r.line, cells: r.cells, name: display(r), classText: r.get("class"), errors: [] as string[], warnings: [] as string[] };
    const err = (...codes: string[]): PlannedFeeRow => ({ ...base, status: "error", errors: [...base.errors, ...codes] });
    if (!year) return err("noYear");
    if (!r.get("lastName") || !r.get("firstName")) base.errors.push("nameMissing");
    if (!r.get("class")) base.errors.push("classMissing");
    if (base.errors.length) return err();
    const who = findPupil(d, { lastName: r.get("lastName"), postName: r.get("postName"), firstName: r.get("firstName"), classText: r.get("class") }, year.id);
    if ("error" in who) return err(who.detail ? `${who.error}:${who.detail}` : who.error);
    const pupil = who.ok;

    if (kind === "payments") {
      const paidOn = readDate(r.get("paidOn"), Number(o.today.slice(0, 4)));
      const amount = readAmount(r.get("amount"));
      if (!paidOn) base.errors.push("dateBad");
      else if (paidOn > o.today) base.errors.push("dateFuture");
      if (amount === null) base.errors.push("amountBad");
      const written = r.get("receipt").replace(/\s+/g, " ").trim();
      if (written.length > 20) base.errors.push("receiptLong");
      if (base.errors.length) return err();
      // "57" -> number 57; "P398" -> 398 with its letters; "204 A" -> 204, kept as written.
      const lead = /^\D{0,4}(\d{1,9})/.exec(written);
      const plainNumber = /^\d{1,9}$/.test(written);
      const ref = parseReceipt(written);
      const receiptNumber = written ? (lead ? Number(lead[1]) : null) : null;
      const receiptText = written && !plainNumber ? (ref?.text ?? written) : null;
      if (!written) base.warnings.push("noReceipt");
      // Fee items named in the row, among this pupil's year and level; anything else is applied to the oldest fees owed.
      const items = d.feeItems.filter((i) => !i.voidedAt && i.academicYearId === pupil.yearId && i.levels.includes(pupil.level));
      const feeItemIds: string[] = [];
      const unknown: string[] = [];
      for (const n of feeNames(r.get("items"))) {
        const hit = items.find((i) => nameKey(i.name) === nameKey(n));
        if (hit) { if (!feeItemIds.includes(hit.id)) feeItemIds.push(hit.id); } else unknown.push(n);
      }
      if (unknown.length) base.warnings.push(`feeUnknown:${unknown.join(", ")}`);
      const payment = { studentId: pupil.studentId, paidOn: paidOn!, amount: amount!, receiptNumber: receiptNumber && receiptNumber > 0 ? receiptNumber : null, receiptText, feeItemIds };
      // Already in the app (an earlier import, or typed by hand), or twice in this file.
      const key = `${pupil.studentId}|${paidOn}|${amount}|${(written || "").toUpperCase().replace(/\s+/g, "")}`;
      const inApp = d.payments.some((p) => !p.voidedAt && p.studentId === pupil.studentId && p.paidOn === paidOn && p.amount === amount
        && ((p.receiptText ?? (p.receiptNumber !== null ? String(p.receiptNumber) : "")).toUpperCase().replace(/\s+/g, "") === (written || "").toUpperCase().replace(/\s+/g, "")));
      const twice = seen.has(key);
      seen.add(key);
      if (inApp) base.warnings.push("alreadyInApp");
      if (twice) base.warnings.push("twiceInFile");
      return { ...base, status: inApp || twice ? "duplicate" : "ready", payment };
    }

    // Exemptions.
    const coversRaw = r.get("covers") || o.defaultCovers || "recurring";
    const ck = plain(coversRaw).replace(/[^a-z]+/g, "");
    let target: { feeItemId: string | null; appliesTo: "recurring" | null } | null = null;
    if (coversRaw === "recurring" || COVERS_RECURRING.includes(ck)) target = { feeItemId: null, appliesTo: "recurring" };
    else if (coversRaw === "all" || COVERS_ALL.includes(ck)) target = { feeItemId: null, appliesTo: null };
    else {
      const items = d.feeItems.filter((i) => !i.voidedAt && i.academicYearId === pupil.yearId && i.levels.includes(pupil.level));
      const hit = items.find((i) => i.id === coversRaw) ?? items.find((i) => nameKey(i.name) === nameKey(coversRaw));
      if (hit) target = { feeItemId: hit.id, appliesTo: null };
    }
    if (!target) return err(`coversUnknown:${coversRaw}`);
    const pctRaw = r.get("percent").replace(/[%\s]/g, "");
    const pct = pctRaw ? Number(pctRaw.replace(",", ".")) : 100;
    if (!Number.isInteger(pct) || pct < 1 || pct > 100) return err("percentBad");
    const reason = [r.get("reason") || o.defaultReason || "", r.get("notes")].filter(Boolean).join(" – ").slice(0, 200);
    if (!reason) return err("reasonMissing");
    const exemption = { studentId: pupil.studentId, ...target, kind: pct === 100 ? ("full" as const) : ("percent" as const), value: pct === 100 ? 0 : pct, reason };
    if (target.appliesTo === "recurring" && !d.feeItems.some((i) => !i.voidedAt && i.planId && i.academicYearId === pupil.yearId && i.levels.includes(pupil.level))) base.warnings.push("noRecurringYet");
    const key = `${pupil.studentId}|${target.feeItemId}|${target.appliesTo}`;
    const inApp = d.exemptions.some((e) => !e.voidedAt && e.studentId === pupil.studentId && e.feeItemId === target!.feeItemId && (e.appliesTo ?? null) === target!.appliesTo);
    const twice = seen.has(key);
    seen.add(key);
    if (inApp) base.warnings.push("exemptAlready");
    if (twice) base.warnings.push("twiceInFile");
    return { ...base, status: inApp || twice ? "duplicate" : "ready", exemption };
  });
}

/**
 * The sync mutations for one chunk of checked rows. Ids come from the import key and the line, so
 * a chunk sent twice saves nothing new. Rows whose pupil has gone since the check are skipped.
 */
export function buildFeeImport(d: Pick<Data, "students" | "payments" | "exemptions" | "feeItems">, siteId: string, key: string, kind: FeeImportKind, rows: Pick<PlannedFeeRow, "line" | "payment" | "exemption">[]) {
  const have = new Set([...d.payments.map((p) => p.id), ...d.exemptions.map((e) => e.id)]);
  const live = new Set(d.students.filter((s) => !s.voidedAt).map((s) => s.id));
  const items = new Set(d.feeItems.filter((i) => !i.voidedAt).map((i) => i.id));
  const muts: Mutation[] = [];
  const lines: number[] = [];
  const skipped: { line: number; error: string }[] = [];
  let already = 0;
  for (const r of rows) {
    const recordId = rowId(key, r.line, kind);
    if (have.has(recordId)) { already++; continue; }
    if (kind === "payments" && r.payment) {
      const fields = { ...r.payment, receiptCode: null, imported: true, feeItemIds: r.payment.feeItemIds.filter((id) => items.has(id)) };
      if (!live.has(fields.studentId)) { skipped.push({ line: r.line, error: "student_not_in_school" }); continue; }
      if (!paymentSchema.safeParse(fields).success) { skipped.push({ line: r.line, error: "invalid" }); continue; }
      muts.push(insertMutation("school.payment", siteId, fields, { mutationId: rowId(key, r.line, `m-${kind}`), recordId }));
      lines.push(r.line);
    } else if (kind === "exemptions" && r.exemption) {
      const fields = r.exemption;
      if (!live.has(fields.studentId)) { skipped.push({ line: r.line, error: "student_not_in_school" }); continue; }
      if (!exemptionSchema.safeParse(fields).success) { skipped.push({ line: r.line, error: "invalid" }); continue; }
      muts.push(insertMutation("school.exemption", siteId, fields, { mutationId: rowId(key, r.line, `m-${kind}`), recordId }));
      lines.push(r.line);
    } else skipped.push({ line: r.line, error: "invalid" });
  }
  return { muts, lines, already, skipped };
}

/** A template with the headers in one language and one example row. */
export function feeTemplateCsv(kind: FeeImportKind, lang: "en" | "fr", exampleClass = "1A"): string {
  const h = FEE_TEMPLATE_HEADERS[kind][lang];
  const sep = lang === "fr" ? ";" : ",";
  const fields = FIELDS[kind];
  const ex: Record<FeeImportKind, Record<"en" | "fr", string[]>> = {
    payments: {
      fr: ["EXEMPLE", "Kalenga", "Marie", exampleClass, "57", "03/11/2026", "10000", "Monthly · Oct 2026", ""],
      en: ["EXAMPLE", "Kalenga", "Marie", exampleClass, "57", "03/11/2026", "10000", "Monthly · Oct 2026", ""],
    },
    exemptions: {
      fr: ["EXEMPLE", "Kalenga", "Marie", exampleClass, "Orphelin", "Frais mensuels", "100", ""],
      en: ["EXAMPLE", "Kalenga", "Marie", exampleClass, "Orphan", "Monthly fees", "100", ""],
    },
  };
  const esc = (c: string) => (/[";,\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return "﻿" + [fields.map((f) => h[f] ?? f), ex[kind][lang]].map((r) => r.map(esc).join(sep)).join("\r\n") + "\r\n";
}
