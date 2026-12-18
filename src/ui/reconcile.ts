/**
 * Bakiye mutabakatı: kullanıcı bankanın gösterdiği gerçek bakiyeyi yazar, uygulama kendi
 * hesapladığı bakiyeyi bilir. Fark tek bir düzeltme işlemine dönüşür.
 *
 * Kararlar:
 *   - Fark = gerçek − uygulama. Banka yüksekse uygulama geliri kaçırmıştır → gelir kaydı;
 *     banka düşükse gider kaydı. Tutar her iki durumda da pozitiftir, yön `kind`'dan gelir.
 *   - Fark sıfırsa düzeltme yoktur (`null`); sıfır tutarlı işlem üretilmez.
 *   - İki bakiye de negatif olabilir; fark işaretli hesaplanır, mutlak değer alınmaz.
 *   - Güvenli tam sayı kuruş olmayan bakiye (1.5, NaN, sonsuz) RangeError fırlatır.
 * React bilmez; testleri reconcile.test.ts.
 */
import type { IsoDate, Kurus } from "@/core";

export interface ReconcileDraft {
  date: IsoDate;
  kind: "income" | "expense";
  /** Positive kuruş. */
  amount: Kurus;
  note: string;
}

/** Bakiye tam sayı kuruş değilse RangeError fırlatır. */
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
