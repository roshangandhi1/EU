import { describe, expect, it } from "vitest";
import { chargeFor, checkReceiptNumber, duplicateReceipts, parseReceipt, receiptKey, receiptLabel, SHARED_BOOK, type Payment, type ReceiptBook, type Synced } from "../src/rules";

const sync = { scopeId: "s", createdBy: "u", deviceId: "d", deviceTime: "2026-12-01T00:00:00Z", serverTime: "2026-12-01T00:00:00Z", updatedServerTime: "2026-12-01T00:00:00Z", editedDeviceTime: "2026-12-01T00:00:00Z", version: 1, fieldVersions: {}, clockSuspect: false, voidedAt: null, voidReason: null };
const book = (id: string, prefix: string, first: number, last: number, assignedTo = SHARED_BOOK): Synced<ReceiptBook> => ({ ...sync, id, prefix, firstNumber: first, lastNumber: last, assignedTo, name: "" }) as Synced<ReceiptBook>;
const pay = (id: string, n: number | null, text: string | null = null, imported = false): Synced<Payment> =>
  ({ ...sync, id, studentId: "p", paidOn: "2026-12-01", amount: 1000, receiptNumber: n, receiptText: text, imported, feeItemIds: [] }) as Synced<Payment>;

describe("receipt books with letters, shared books and imported receipts (Nakhjavani, 6 Dec 2026)", () => {
  const books = [book("p", "P", 398, 2000), book("i", "I", 447, 2000)];

  it("reads typed receipts", () => {
    expect(parseReceipt("P398")).toEqual({ prefix: "P", number: 398, text: "P398" });
    expect(parseReceipt(" p-398 ")).toEqual({ prefix: "P", number: 398, text: "P398" });
    expect(parseReceipt("398")).toEqual({ prefix: "", number: 398, text: "398" });
    expect(parseReceipt("204 A")).toBeNull();
    expect(parseReceipt("P")).toBeNull();
  });

  it("lets anyone at the school use a shared book, with the right letters", () => {
    expect(checkReceiptNumber("P398", "anyone", books, [])).toBeNull();
    expect(checkReceiptNumber("I447", "anyone", books, [])).toBeNull();
    expect(checkReceiptNumber("I400", "anyone", books, [])).toBe("not_in_assigned_book");
    expect(checkReceiptNumber("398", "anyone", books, [])).toBe("not_in_assigned_book");
    expect(checkReceiptNumber(500, "u1", [book("own", "", 1, 1000, "u1")], [])).toBeNull();
    expect(checkReceiptNumber(500, "u2", [book("own", "", 1, 1000, "u1")], [])).toBe("not_in_assigned_book");
  });

  it("keeps new receipts unique per book, but ignores imported old receipts", () => {
    const ps = [pay("a", 500, "P500"), pay("b", 398, null, true), pay("c", 27, null, true), pay("d", 27, null, true)];
    expect(checkReceiptNumber("P500", "x", books, ps)).toBe("already_used");
    expect(checkReceiptNumber("I500", "x", books, ps)).toBeNull();
    expect(checkReceiptNumber("P398", "x", books, ps)).toBeNull();
    expect([...duplicateReceipts(ps).keys()]).toEqual([]);
    expect(receiptKey(pay("e", 204, "204 A"))).toBe("204A");
    expect(receiptLabel(pay("e", 204, "204 A"))).toBe("#204 A");
  });

  it("an exemption from recurring fees leaves one-off fees charged", () => {
    const ex = [{ studentId: "p", feeItemId: null, kind: "full" as const, value: 0, reason: "x", appliesTo: "recurring" as const }];
    expect(chargeFor({ amount: 10000, planId: "plan" }, "oct", ex)).toBe(0);
    expect(chargeFor({ amount: 1500, planId: null }, "minerval", ex)).toBe(1500);
    expect(chargeFor({ amount: 1500, planId: null }, "minerval", [{ ...ex[0]!, appliesTo: null }])).toBe(0);
  });
});
