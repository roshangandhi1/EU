import { bookUsableBy, receiptKey, type Payment, type ReceiptBook, type Synced } from "@eu/schools";

/** The receipt books the user may write from (their own and the school's shared ones, not voided), lowest numbers first. */
export function booksOf(userId: string, books: readonly Synced<ReceiptBook>[]): Synced<ReceiptBook>[] {
  return books
    .filter((b) => !b.voidedAt && bookUsableBy(b, userId))
    .sort((a, b) => a.firstNumber - b.firstNumber || (a.prefix ?? "").localeCompare(b.prefix ?? ""));
}

/** "P398–P2000". */
export const bookRange = (b: Pick<ReceiptBook, "prefix" | "firstNumber" | "lastNumber">) => `${b.prefix ?? ""}${b.firstNumber}–${b.prefix ?? ""}${b.lastNumber}`;

/** The next free receipt in one book: one after the highest used in it, or its first number. Null when the book is full. */
export function nextInBook(b: Synced<ReceiptBook>, payments: readonly Synced<Payment>[]): string | null {
  const prefix = (b.prefix ?? "").toUpperCase();
  const taken = new Set(payments.filter((p) => !p.voidedAt && !p.imported).map((p) => receiptKey(p)));
  const inBook = payments
    .filter((p) => !p.voidedAt && !p.imported && p.receiptNumber !== null && p.receiptNumber >= b.firstNumber && p.receiptNumber <= b.lastNumber && receiptKey(p) === `${prefix}${p.receiptNumber}`)
    .map((p) => p.receiptNumber!);
  let next = inBook.length ? Math.max(...inBook) + 1 : b.firstNumber;
  while (next <= b.lastNumber && taken.has(`${prefix}${next}`)) next++;
  return next <= b.lastNumber ? `${prefix}${next}` : null;
}

/**
 * The receipt to suggest next: the next free one in the first of the user's books that is not full.
 * Null when every book is used up.
 */
export function suggestReceipt(userId: string, books: readonly Synced<ReceiptBook>[], payments: readonly Synced<Payment>[]): string | null {
  for (const b of booksOf(userId, books)) {
    const n = nextInBook(b, payments);
    if (n) return n;
  }
  return null;
}
