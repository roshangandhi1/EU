import { describe, expect, it } from "vitest";
import {
  addMonths, attendanceBand, nextWorkingDay, registerDeadline, boreholeDown, chronicAbsence, localNow, registerDueDay, schoolDaysBack, seasonElapsed,
  survivalCounts, triggerProgress, visitOverdue, weekFlag,
} from "../lib/attention-core";

describe("schools rules", () => {
  it("bands attendance: amber below 90, red below 80", () => {
    expect(attendanceBand(null)).toBe("none");
    expect(attendanceBand(90)).toBe("good");
    expect(attendanceBand(89.9)).toBe("amber");
    expect(attendanceBand(80)).toBe("amber");
    expect(attendanceBand(79.9)).toBe("red");
  });

  it("expects today's registers only from 17:00, else the previous school day", () => {
    const all = () => true;
    // Wednesday 2 Dec 2026
    expect(registerDueDay({ date: "2026-12-02", hour: 16 }, all)).toBe("2026-12-01");
    expect(registerDueDay({ date: "2026-12-02", hour: 17 }, all)).toBe("2026-12-02");
    // Monday morning: Friday's registers
    expect(registerDueDay({ date: "2026-12-07", hour: 9 }, all)).toBe("2026-12-04");
    // Saturday: Friday
    expect(registerDueDay({ date: "2026-12-05", hour: 20 }, all)).toBe("2026-12-04");
    // Holidays: nothing in session
    expect(registerDueDay({ date: "2026-12-30", hour: 18 }, (d) => d < "2026-12-19")).toBe("2026-12-18");
    expect(registerDueDay({ date: "2026-12-30", hour: 18 }, () => false)).toBeNull();
  });

  it("gives afternoon registers until 11:00 the next working day (Saturday included)", () => {
    const all = () => true;
    // Wednesday 2 Dec 2026, 10:00: Tuesday's afternoon registers are not late yet, Monday's are.
    expect(registerDueDay({ date: "2026-12-02", hour: 10 }, all, "afternoon")).toBe("2026-11-30");
    expect(registerDueDay({ date: "2026-12-02", hour: 11 }, all, "afternoon")).toBe("2026-12-01");
    // Even at 18:00, today's afternoon registers are not due yet.
    expect(registerDueDay({ date: "2026-12-02", hour: 18 }, all, "afternoon")).toBe("2026-12-01");
    // Friday's afternoon registers are due Saturday 11:00: admin works on Saturdays.
    expect(registerDueDay({ date: "2026-12-05", hour: 10 }, all, "afternoon")).toBe("2026-12-03");
    expect(registerDueDay({ date: "2026-12-05", hour: 11 }, all, "afternoon")).toBe("2026-12-04");
    expect(registerDueDay({ date: "2026-12-07", hour: 9 }, all, "afternoon")).toBe("2026-12-04");
    expect(registerDeadline("2026-12-04", "afternoon")).toEqual({ date: "2026-12-05", hour: 11 });
    expect(registerDeadline("2026-12-04", "morning")).toEqual({ date: "2026-12-04", hour: 17 });
    // Sunday is not a working day.
    expect(nextWorkingDay("2026-12-05")).toBe("2026-12-07");
  });

  it("lists school days newest first, skipping weekends", () => {
    expect(schoolDaysBack("2026-12-07", 3)).toEqual(["2026-12-07", "2026-12-04", "2026-12-03"]);
  });

  it("flags chronic absence: 3 in a row or 5 of the last 10", () => {
    const days = schoolDaysBack("2026-12-11", 10);
    expect(chronicAbsence(days, new Set(days.slice(0, 3)))).toMatchObject({ streak: 3, flagged: true });
    expect(chronicAbsence(days, new Set(days.slice(0, 2)))).toMatchObject({ streak: 2, flagged: false });
    const scattered = new Set([days[1]!, days[3]!, days[5]!, days[7]!, days[9]!]);
    expect(chronicAbsence(days, scattered)).toMatchObject({ streak: 0, inWindow: 5, flagged: true });
    expect(chronicAbsence(days, new Set([days[1]!, days[3]!, days[5]!, days[7]!]))).toMatchObject({ flagged: false });
  });
});

describe("borehole rules", () => {
  it("counts days down from the first failing visit in the latest run", () => {
    const visits = [
      { visitedOn: "2026-11-01", pumpDelivers: true },
      { visitedOn: "2026-11-28", pumpDelivers: false },
      { visitedOn: "2026-12-01", pumpDelivers: false },
    ];
    expect(boreholeDown(visits, [], "2026-12-02")).toMatchObject({ down: true, since: "2026-11-28", days: 4, severity: "critical" });
    expect(boreholeDown(visits.slice(0, 1), [], "2026-12-02")).toMatchObject({ down: false });
    expect(boreholeDown([{ visitedOn: "2026-12-01", pumpDelivers: false }], [], "2026-12-02")).toMatchObject({ days: 1, severity: "warning" });
  });

  it("treats an open no-water fault as down, unless a later visit found water", () => {
    const fault = { kind: "fault", severity: "no_water", openedOn: "2026-11-20", dueOn: null };
    expect(boreholeDown([], [fault], "2026-12-02")).toMatchObject({ down: true, since: "2026-11-20" });
    expect(boreholeDown([{ visitedOn: "2026-11-25", pumpDelivers: true }], [fault], "2026-12-02")).toMatchObject({ down: false });
    expect(boreholeDown([], [{ ...fault, severity: "minor" }], "2026-12-02")).toMatchObject({ down: false });
  });

  it("wants a visit every quarter", () => {
    expect(visitOverdue(null, "2026-12-02")).toEqual({ overdue: true, days: null });
    expect(visitOverdue("2026-09-02", "2026-12-02")).toEqual({ overdue: false, days: 91 });
    expect(visitOverdue("2026-09-01", "2026-12-02")).toEqual({ overdue: true, days: 92 });
  });
});

describe("forestry rules", () => {
  it("adds months, clamping to the month's end", () => {
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonths("2026-12-15", 12)).toBe("2027-12-15");
  });

  it("tracks the 3, 6 and 12 month survival counts", () => {
    const planted = "2026-08-01";
    expect(survivalCounts(planted, [], "2026-10-20").map((s) => s.state)).toEqual(["upcoming", "later", "later"]);
    expect(survivalCounts(planted, [], "2026-11-01").map((s) => s.state)).toEqual(["due", "later", "later"]);
    expect(survivalCounts(planted, [], "2026-12-01").map((s) => s.state)).toEqual(["overdue", "later", "later"]);
    // A count made up to 14 days early satisfies it.
    expect(survivalCounts(planted, ["2026-10-20"], "2026-12-01")[0]!.state).toBe("done");
  });

  it("knows the weekly report deadlines", () => {
    const mon = "2026-11-30";
    expect(weekFlag(mon, "draft", { date: "2026-12-02", hour: 12 })).toBeNull();
    expect(weekFlag(mon, "draft", { date: "2026-12-04", hour: 12 })).toMatchObject({ kind: "submit_soon", severity: "warning" });
    expect(weekFlag(mon, "draft", { date: "2026-12-05", hour: 11 })).toMatchObject({ kind: "submit_soon" });
    expect(weekFlag(mon, "draft", { date: "2026-12-05", hour: 12 })).toMatchObject({ kind: "not_submitted", severity: "critical" });
    expect(weekFlag(mon, "submitted", { date: "2026-12-07", hour: 9 })).toBeNull();
    expect(weekFlag(mon, "submitted", { date: "2026-12-07", hour: 10 })).toMatchObject({ kind: "not_signed" });
    expect(weekFlag(mon, "signed_off", { date: "2026-12-20", hour: 10 })).toBeNull();
  });

  it("converts to programme time (UTC+2)", () => {
    expect(localNow(new Date("2026-12-02T22:30:00Z"))).toMatchObject({ date: "2026-12-03", hour: 0 });
  });
});

describe("EU 70% trigger", () => {
  it("sums the period's value, takes 70%, and judges pace per activity", () => {
    const r = triggerProgress({
      periodStart: "2026-10-17",
      triggerOn: "2027-05-15",
      share: 0.7,
      today: "2027-01-15",
      indicators: [
        { code: "1.1.1", unitEur: 13_200, target: 100, planned: 36, achieved: 1, live: true, seasonal: false },
        { code: "2.2.1", unitEur: 3_000, target: 400, planned: 260, achieved: 200, live: true, seasonal: true },
        { code: "3.2.1", unitEur: 180_000, target: 2, planned: 1, achieved: 0, live: false, seasonal: false },
        { code: "4.1.1", unitEur: 25_000, target: 1, planned: null, achieved: 0, live: false, seasonal: false },
      ],
    });
    expect(r.total).toBe(100 * 13_200 + 400 * 3_000 + 2 * 180_000 + 25_000);
    expect(r.trigger).toBe(Math.round(r.total * 0.7));
    expect(r.achieved).toBe(13_200 + 600_000);
    const by = Object.fromEntries(r.rows.map((x) => [x.code, x]));
    expect(by["1.1.1"]!.state).toBe("behind");
    expect(by["2.2.1"]!.state).toBe("on_pace");
    expect(by["3.2.1"]!.state).toBe("lump");
    expect(by["4.1.1"]).toBeUndefined();
  });

  it("over-delivery counts and the season drives planting pace", () => {
    const r = triggerProgress({
      periodStart: "2026-10-17", triggerOn: "2027-05-15", share: 0.7, today: "2027-05-20",
      indicators: [{ code: "2.2.1", unitEur: 3_000, target: 10, planned: 5, achieved: 20, live: true, seasonal: true }],
    });
    expect(r.reached).toBe(true);
    expect(r.rows[0]!.state).toBe("done");
    // Seasonal: none of the season has passed in October, all of it by April.
    expect(seasonElapsed("2026-10-17", "2027-05-15", "2026-10-31")).toBe(0);
    expect(seasonElapsed("2026-10-17", "2027-05-15", "2027-04-10")).toBe(1);
  });
});
