/**
 * Tampon eşiği: "şu tutarın altına düşme" sorusunun cevabı. Kullanıcı bir eşik verir
 * (ör. 10.000 TL) ve tahminde gün sonu bakiyesi bu eşiğin altına inen günleri görür.
 *
 * Kararlar:
 *   - Eşik tanımsız ya da sıfır/negatifse özellik kapalıdır: uyarı yok, sayaç sıfır.
 *   - Eşiğe eşit olmak "altına inmek" değildir; yalnız kesin küçük değerler sayılır.
 *   - Eksi bakiye de pozitif bir eşiğin altındadır, yani sayılır.
 *   - `monthsBelow` ay başına ilk düşüş gününü tutar; günler eskiden yeniye gezildiği için
 *     Map'in ekleme sırası doğal olarak kronolojiktir.
 * React bilmez; testleri buffer.test.ts.
 */
import type { ForecastDay, IsoDate, Kurus } from "@/core";

export interface BufferAlert {
  /** First day whose closing < threshold; null if none. */
  firstBelow: IsoDate | null;
  /** Number of days whose closing < threshold. */
  daysBelow: number;
  /** For each month "YYYY-MM" that has a day below the threshold: the first such day. Insertion order = chronological. */
  monthsBelow: Map<string, IsoDate>;
}

/** True when threshold > 0 and closing < threshold. */
export function belowBuffer(closing: Kurus, threshold: Kurus | undefined): boolean {
  return threshold !== undefined && threshold > 0 && closing < threshold;
}

/** threshold undefined or <= 0 → feature off: { firstBelow: null, daysBelow: 0, monthsBelow: empty Map }. */
export function bufferAlert(
  days: readonly ForecastDay[],
  threshold: Kurus | undefined,
): BufferAlert {
  const monthsBelow = new Map<string, IsoDate>();
  let first: IsoDate | null = null;
  let count = 0;
  for (const day of days) {
    if (!belowBuffer(day.closing, threshold)) continue;
    first ??= day.date;
    count++;
    const month = day.date.slice(0, 7);
    if (!monthsBelow.has(month)) monthsBelow.set(month, day.date);
  }
  return { firstBelow: first, daysBelow: count, monthsBelow };
}
