/**
 * Reconciles the recorded balance with the bank balance through one adjustment.
 * A positive difference creates income and a negative difference creates an expense.
 * Matching balances need no adjustment. Both balances must be safe integers.
 */
import type { IsoDate, Kurus } from "@/core";

export interface ReconcileDraft {
  date: IsoDate;
  kind: "income" | "expense";
  /** Positive amount in minor currency units. */
  amount: Kurus;
  note: string;
}

/** Throws RangeError unless the balance is an integer amount in minor currency units. */
function assertBalance(value: Kurus, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} tam sayı kuruş olmalı: ${String(value)}`);
  }
}

/** actual - appBalance (signed), for showing "difference" while the user types. */
export function reconcileDiff(appBalance: Kurus, actual: Kurus): Kurus {
  assertBalance(appBalance, "Uygulama bakiyesi");
  assertBalance(actual, "Gerçek bakiye");
  return actual - appBalance;
}

/**
 * appBalance: what the app thinks; actual: what the bank shows (both may be negative).
 * diff = actual - appBalance. diff === 0 → null. diff > 0 → income of diff. diff < 0 → expense of -diff.
 * note is passed through unchanged.
 * Throws RangeError if either balance is not a safe integer.
 */
export function reconcileDraft(
  appBalance: Kurus,
  actual: Kurus,
  date: IsoDate,
  note: string,
): ReconcileDraft | null {
  const diff = reconcileDiff(appBalance, actual);
  if (diff === 0) return null;
  if (diff > 0) return { date, kind: "income", amount: diff, note };
  return { date, kind: "expense", amount: -diff, note };
}
