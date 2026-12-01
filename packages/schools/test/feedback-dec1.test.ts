import { describe, expect, it } from "vitest";
import { dayAverage } from "../src/attendance";

const meta = (id: string) => ({ id, scopeId: "s", deviceTime: "2026-12-01T08:00:00Z", serverTime: null, voidedAt: null });
const enr = (id: string, studentId: string, classId: string) => ({ ...meta(id), studentId, classId, academicYearId: "y", enrolledOn: "2026-09-01", leftOn: null, status: "active" as const });

describe("dayAverage", () => {
  const enrolments = [enr("e1", "a", "c1"), enr("e2", "b", "c1"), enr("e3", "c", "c1"), enr("e4", "d", "c2"), enr("e5", "e", "c2")];
  const registers = [{ ...meta("r1"), classId: "c1", date: "2026-12-01" }];
  const absences = [{ ...meta("x1"), studentId: "a", classId: "c1", date: "2026-12-01", reason: "sick" as const }];
  it("counts only classes whose roll is done", () => {
    const r = dayAverage("2026-12-01", ["c1", "c2"], enrolments, absences, registers);
    expect(r).toMatchObject({ classes: 2, taken: 1, enrolled: 3, present: 2 });
    expect(r.percent).toBeCloseTo(66.67, 1);
  });
  it("is null when no roll is done", () => {
    expect(dayAverage("2026-12-02", ["c1", "c2"], enrolments, absences, registers).percent).toBeNull();
  });
});

import { classCodeOf, plainCode } from "../src/levels";
describe("class codes (S5)", () => {
  it("uses the class's own code, else level and section", () => {
    expect(classCodeOf({ level: 7, section: "A", code: "1hp" })).toBe("1HP");
    expect(classCodeOf({ level: 1, section: "B", code: null })).toBe("1B");
    expect(plainCode(" c.p.p.a ")).toBe("CPPA");
  });
});
