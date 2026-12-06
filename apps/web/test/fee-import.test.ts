import { describe, expect, it } from "vitest";
import { feeNames, findPupil, planFeeImport, readAmount, readFeeFile } from "../lib/fee-import";

const sync = { scopeId: "nak", createdBy: "u", deviceId: "d", deviceTime: "2026-12-01T00:00:00Z", serverTime: "2026-12-01T00:00:00Z", updatedServerTime: "2026-12-01T00:00:00Z", editedDeviceTime: "2026-12-01T00:00:00Z", version: 1, fieldVersions: {}, clockSuspect: false, voidedAt: null, voidReason: null };
const Y = "y1";
const cls = (id: string, level: number, section: string) => ({ ...sync, id, academicYearId: Y, level, section, shift: "morning", code: null, name: null, classroomId: null });
const stu = (id: string, last: string, post: string, first: string) => ({ ...sync, id, studentNumber: id, lastName: last, postName: post, firstName: first, sex: "F" });
const enr = (sid: string, cid: string) => ({ ...sync, id: `e-${sid}`, studentId: sid, classId: cid, academicYearId: Y, enrolledOn: "2026-09-01", leftOn: null, status: "active" });
const d = {
  years: [{ ...sync, id: Y, label: "2026-2027", startsOn: "2026-09-01", endsOn: "2027-07-02" }],
  classes: [cls("c1a", 1, "A"), cls("c21a", 21, "A"), cls("c3a", 3, "A")],
  students: [stu("s1", "Abedi", "bin Mwembo", "Ermos"), stu("s2", "Cimbalanga", "Cibindi", "Enold"), stu("s3", "Kabwe", "", "François"), stu("s4", "Kabwe", "", "Pierre"), stu("s5", "Banza", "", "Marie"), stu("s6", "Banza", "", "Marie")],
  enrolments: [enr("s1", "c1a"), enr("s2", "c21a"), enr("s3", "c1a"), enr("s4", "c3a"), enr("s5", "c3a"), enr("s6", "c3a")],
  feeItems: [{ ...sync, id: "oct", academicYearId: Y, termId: null, name: "Monthly · Oct 2026", levels: [1, 2], amount: 10000, dueOn: "2026-10-01", planId: "plan", periodEndsOn: "2026-10-31" }],
  payments: [], exemptions: [],
} as never;

describe("fee import (Nakhjavani, 6 Dec 2026)", () => {
  it("reads amounts and fee names as written in the sheet", () => {
    expect(readAmount("10 000")).toBe(10000);
    expect(readAmount("10.000 FC")).toBe(10000);
    expect(readAmount("abc")).toBeNull();
    expect(feeNames("Monthly · Oct 2026 (10 000 FC); Monthly · Nov 2026 (10 000 FC)")).toEqual(["Monthly · Oct 2026", "Monthly · Nov 2026"]);
  });

  it("finds the pupil by name and class, never guessing", () => {
    expect(findPupil(d, { lastName: "ABEDI", postName: "Bin Mwembo", firstName: "Ermos", classText: "1A" }, Y)).toEqual({ ok: { studentId: "s1", classId: "c1a", level: 1, yearId: Y } });
    expect(findPupil(d, { lastName: "Kabwe", postName: "", firstName: "François", classText: "1A" }, Y)).toMatchObject({ ok: { studentId: "s3" } });
    expect(findPupil(d, { lastName: "Kabwe", postName: "", firstName: "Pierre", classText: "1A" }, Y)).toEqual({ error: "pupilOtherClass", detail: "3A" });
    expect(findPupil(d, { lastName: "Banza", postName: "", firstName: "Marie", classText: "3A" }, Y)).toEqual({ error: "pupilAmbiguous" });
    expect(findPupil(d, { lastName: "Nobody", postName: "", firstName: "X", classText: "1A" }, Y)).toEqual({ error: "pupilUnknown" });
    expect(findPupil(d, { lastName: "Cimbalanga", postName: "Cibindi", firstName: "Enold", classText: "21A" }, Y)).toMatchObject({ ok: { studentId: "s2", level: 21 } });
  });

  it("plans payments with old receipts kept as written", () => {
    const csv = "SURNAME,Post-name,First name,Class,Paper receipt no.,Date paid,Amount (FC),Fee items,Notes\n"
      + "Abedi,bin Mwembo,Ermos,1A,57,03/11/2026,10000,Monthly · Oct 2026 (10 000 FC),\n"
      + "Abedi,bin Mwembo,Ermos,1A,204 A,04/11/2026,10000,Monthly · Nov 2026 (10 000 FC),\n"
      + "Abedi,bin Mwembo,Ermos,1A,57,03/11/2026,10000,,\n"
      + "Nobody,,X,1A,,03/11/2026,10000,,\n";
    const rows = planFeeImport(d, readFeeFile(csv, "payments"), "payments", { today: "2026-12-06" });
    expect(rows.map((r) => r.status)).toEqual(["ready", "ready", "duplicate", "error"]);
    expect(rows[0]!.payment).toMatchObject({ receiptNumber: 57, receiptText: null, feeItemIds: ["oct"] });
    expect(rows[1]!.payment).toMatchObject({ receiptNumber: 204, receiptText: "204 A", feeItemIds: [] });
    expect(rows[1]!.warnings).toEqual(["feeUnknown:Monthly · Nov 2026"]);
  });

  it("plans exemptions from monthly fees by default", () => {
    const csv = "SURNAME,Post-name,First name,Class,Exemption,Notes\nCimbalanga,Cibindi,Enold,21A,Ne paie pas (exonéré),\nAbedi,bin Mwembo,Ermos,1A,Orphelin,\n";
    const rows = planFeeImport(d, readFeeFile(csv, "exemptions"), "exemptions", { today: "2026-12-06", defaultCovers: "recurring" });
    expect(rows.map((r) => r.status)).toEqual(["ready", "ready"]);
    expect(rows[0]!.exemption).toEqual({ studentId: "s2", feeItemId: null, appliesTo: "recurring", kind: "full", value: 0, reason: "Ne paie pas (exonéré)" });
    expect(rows[0]!.warnings).toEqual(["noRecurringYet"]);
  });
});
