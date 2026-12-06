import type { ActionMap, Role } from "@eu/core";

const all: Role[] = ["system_admin", "programme_manager", "stream_lead", "headteacher", "school_admin"];
const managers: Role[] = ["system_admin", "programme_manager", "stream_lead"];

// ---- Marks (notes): entering marks. Scheme and subjects use school.configure. ----
const marksActions = {
  "marks.write": { stream: "schools", roles: all, configurable: true, label: { en: "Enter marks", fr: "Saisir les notes" } },
} satisfies ActionMap;

/**
 * Named schools actions and the roles that hold them (scope doc, "Users, roles and permissions").
 *
 * Site roles (headteacher, school_admin) are assigned to one school, so whatever they hold applies
 * to that school only. The headteacher sets up and runs their own school without the programme team:
 * academic years, terms, rooms, classes, fee schedule, exemptions, receipt books and phone letters
 * (school.configure), and may export their own pupils' records. The school administrator does the
 * daily work (pupils, registers, payments) but does not configure.
 */
export const schoolsActions = {
  "school.read": { stream: "schools", roles: all },
  "school.configure": {
    stream: "schools", roles: [...managers, "headteacher"], configurable: true,
    label: { en: "Set up the school (years, terms, rooms, fees, receipt books, phones)", fr: "Paramétrer l'école (années, périodes, salles, frais, carnets, téléphones)" },
  },
  "student.write": { stream: "schools", roles: all, configurable: true, label: { en: "Enrol pupils and edit their details", fr: "Inscrire des élèves et modifier leurs informations" } },
  "enrolment.write": { stream: "schools", roles: all },
  "attendance.write": { stream: "schools", roles: all },
  "payment.write": { stream: "schools", roles: all },
  /** Programme staff entering payments on behalf of a school are not tied to a receipt book of their own. */
  "payment.any_receipt": { stream: "schools", roles: managers },
  /** Bulk import of past payments and exemptions from a spreadsheet (old receipts kept as written). */
  "payment.import": {
    stream: "schools", roles: [...managers, "headteacher"], configurable: true,
    label: { en: "Import past payments and exemptions from a spreadsheet", fr: "Importer des paiements passés et des exonérations depuis un tableur" },
  },
  "payment.void": { stream: "schools", roles: ["system_admin", "programme_manager", "headteacher"], configurable: true, label: { en: "Cancel a payment", fr: "Annuler un paiement" } },
  "conflict.resolve": { stream: "schools", roles: ["system_admin", "programme_manager", "stream_lead", "headteacher"] },
  "export.identifiable": { stream: "schools", roles: [...managers, "headteacher"] },
  "report.aggregate": { stream: "schools", roles: [...all, "viewer"] },
  ...marksActions,
  /** Evidence mode on the reports page (counts only what the server held by a cut-off): for assessors and programme staff. */
  "report.evidence": { stream: "schools", roles: managers },

  // ---- Configurable on Admin > Settings (feedback of 1 Dec 2026) ----
  "student.delete": {
    stream: "schools", roles: [...managers, "headteacher"], configurable: true,
    label: { en: "Delete a pupil (web; a system administrator can restore it)", fr: "Supprimer un élève (web ; un administrateur système peut le restaurer)" },
  },
  "class.configure": {
    stream: "schools", roles: [...managers, "headteacher"], configurable: true,
    label: { en: "Edit the class list of a school year (code, name, shift)", fr: "Modifier la liste des classes d'une année (code, nom, vacation)" },
  },
  "marks.mobile": {
    stream: "schools", roles: [...managers, "headteacher"], configurable: true,
    label: { en: "Enter marks on the phone (also needs \"Enter marks\")", fr: "Saisir les notes sur le téléphone (demande aussi « Saisir les notes »)" },
  },
  "payment.redate": {
    stream: "schools", roles: all, configurable: true,
    label: { en: "Correct the date of a payment (the original date stays in the history)", fr: "Corriger la date d'un paiement (la date d'origine reste dans l'historique)" },
  },
  "profile.fees": { stream: "schools", roles: all, configurable: true, label: { en: "Pupil profile: see fees owed and paid", fr: "Fiche élève : voir les frais dus et payés" } },
  "profile.attendance": { stream: "schools", roles: all, configurable: true, label: { en: "Pupil profile: see attendance", fr: "Fiche élève : voir les présences" } },
  "profile.marks": { stream: "schools", roles: all, configurable: true, label: { en: "Pupil profile: see marks", fr: "Fiche élève : voir les notes" } },
  "tile.pupils": { stream: "schools", roles: all, configurable: true, label: { en: "Home screen: total pupils tile", fr: "Accueil : tuile « total des élèves »" } },
  "tile.fees": { stream: "schools", roles: all, configurable: true, label: { en: "Home screen: fees owed and fees recouped tiles", fr: "Accueil : tuiles « frais dus » et « frais perçus »" } },
  "tile.registers": { stream: "schools", roles: all, configurable: true, label: { en: "Home screen: rolls (appels) done today tile", fr: "Accueil : tuile « appels faits aujourd'hui »" } },
} satisfies ActionMap;

export type SchoolsAction = keyof typeof schoolsActions;
