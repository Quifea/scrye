/**
 * Flag forecast days with closing balances strictly below a positive threshold. An absent or
 * nonpositive threshold disables alerts. `monthsBelow` stores each month's first shortfall in
 * chronological order.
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
