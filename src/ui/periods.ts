/**
 * Defines monthly periods from a selected start day, fixed 14-day blocks, and custom
 * inclusive ranges. Date arithmetic uses @/core.
 */
import {
  addDays,
  addMonthsToYearMonth,
  daysInMonth,
  diffDays,
  formatIsoDate,
  isValidIsoDate,
  maxDate,
  parseIsoDate,
  type ForecastDay,
  type IsoDate,
  type Kurus,
} from "@/core";
import type { RangeSpec } from "@/storage";

/** Additional period calendar definition matching scrye.yaml. */
export type { RangeSpec };

/** Inclusive date range. */
export interface Period {
  start: IsoDate;
  end: IsoDate;
}

/** Actual cash flow before today, in positive minor currency units. */
export interface PastFlow {
  date: IsoDate;
  kind: "income" | "expense";
  amount: Kurus;
}

/** Period income, expenses, net cash flow, and forecast indicators. */
export interface PeriodSummary {
  income: Kurus;
  /** Nonnegative expense total including forecast variable spending. */
  expense: Kurus;
  /** income - expense */
  net: Kurus;
  /** Closing balance on the final day, or null before today or beyond the forecast. */
  closing: Kurus | null;
  /** Lowest forecast close from max(start, today) through end, or null if absent. */
  lowest: { date: IsoDate; closing: Kurus } | null;
  /** First forecast day in the period with a negative closing balance, or null if absent. */
  firstNegative: IsoDate | null;
  /** Whether the period extends beyond the final forecast day. */
  beyondHorizon: boolean;
}

const BIWEEKLY_DAYS = 14;

function assertValidDate(date: IsoDate, label: string): void {
  if (!isValidIsoDate(date)) {
    throw new RangeError(`Geçersiz ${label} tarihi: "${date}"`);
  }
}

function assertMonthlyDay(day: number): void {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new RangeError(`Aylık dönem günü 1..31 arası tam sayı olmalı: ${String(day)}`);
  }
}

function assertValidPeriod(period: Period): void {
  assertValidDate(period.start, "dönem başlangıç");
  assertValidDate(period.end, "dönem bitiş");
  if (period.start > period.end) {
    throw new RangeError(
      `Dönem başlangıcı bitişinden sonra olamaz: ${period.start}..${period.end}`,
    );
  }
}

function clampedMonthDate(year: number, month: number, day: number): IsoDate {
  if (year < 1 || year > 9999) {
    throw new RangeError(`Yıl desteklenen aralık dışında: ${String(year)}`);
  }
  return formatIsoDate({ year, month, day: Math.min(day, daysInMonth(year, month)) });
}

function monthlyPeriod(year: number, month: number, day: number): Period {
  const start = clampedMonthDate(year, month, day);
  const next = addMonthsToYearMonth(year, month, 1);
  const end = addDays(clampedMonthDate(next.year, next.month, day), -1);
  return { start, end };
}

function normalizeCustom(start: IsoDate, end: IsoDate): Period {
  assertValidDate(start, "özel aralık başlangıç");
  assertValidDate(end, "özel aralık bitiş");
  return start <= end ? { start, end } : { start: end, end: start };
}

/** Finds the period covering a date, using the latest monthly start on or before it. */
export function periodAt(spec: RangeSpec, date: IsoDate): Period {
  assertValidDate(date, "hedef");
  switch (spec.kind) {
    case "monthly": {
      assertMonthlyDay(spec.day);
      const { year, month } = parseIsoDate(date);
      const thisMonthStart = clampedMonthDate(year, month, spec.day);
      if (date >= thisMonthStart) {
        return monthlyPeriod(year, month, spec.day);
      }
      const prev = addMonthsToYearMonth(year, month, -1);
      return monthlyPeriod(prev.year, prev.month, spec.day);
    }
    case "biweekly": {
      assertValidDate(spec.anchor, "dayanak");
      const block = Math.floor(diffDays(spec.anchor, date) / BIWEEKLY_DAYS);
      const start = addDays(spec.anchor, block * BIWEEKLY_DAYS);
      return { start, end: addDays(start, BIWEEKLY_DAYS - 1) };
    }
    case "custom":
      return normalizeCustom(spec.start, spec.end);
  }
}

/** Shifts a period forward or backward by the given number of steps. */
export function shiftPeriod(spec: RangeSpec, period: Period, steps: number): Period {
  assertValidPeriod(period);
  if (!Number.isInteger(steps)) {
    throw new RangeError(`Adım sayısı tam sayı olmalı: ${String(steps)}`);
  }
  switch (spec.kind) {
    case "monthly": {
      assertMonthlyDay(spec.day);
      const { year, month } = parseIsoDate(period.start);
      const target = addMonthsToYearMonth(year, month, steps);
      return monthlyPeriod(target.year, target.month, spec.day);
    }
    case "biweekly": {
      assertValidDate(spec.anchor, "dayanak");
      const start = addDays(period.start, steps * BIWEEKLY_DAYS);
      return { start, end: addDays(start, BIWEEKLY_DAYS - 1) };
    }
    case "custom":
      return normalizeCustom(spec.start, spec.end);
  }
}

/** Number of days including both endpoints. */
export function periodLength(period: Period): number {
  assertValidPeriod(period);
  return diffDays(period.start, period.end) + 1;
}

/** Yields each date in order, including both endpoints. */
export function periodDays(period: Period): IsoDate[] {
  const length = periodLength(period);
  const result: IsoDate[] = [];
  for (let offset = 0; offset < length; offset++) {
    result.push(addDays(period.start, offset));
  }
  return result;
}

/** Summarizes actual cash flows before today and forecast days from today onward. */
export function summarizePeriod(
  period: Period,
  days: readonly ForecastDay[],
  past: readonly PastFlow[],
  today: IsoDate,
): PeriodSummary {
  assertValidPeriod(period);
  assertValidDate(today, "bugün");

  let income: Kurus = 0;
  let expense: Kurus = 0;

  for (const flow of past) {
    assertValidDate(flow.date, "geçmiş akış");
    if (flow.date < period.start || flow.date > period.end || flow.date >= today) continue;
    if (flow.kind === "income") income += flow.amount;
    else expense += flow.amount;
  }

  const forecastStart = maxDate(period.start, today);
  let closing: Kurus | null = null;
  let lowest: { date: IsoDate; closing: Kurus } | null = null;
  let firstNegative: IsoDate | null = null;

  for (const day of days) {
    assertValidDate(day.date, "tahmin günü");
    if (day.date < forecastStart || day.date > period.end) continue;
    income += day.income;
    expense -= day.expense + day.variable;
    if (day.date === period.end) closing = day.closing;
    if (
      lowest === null ||
      day.closing < lowest.closing ||
      (day.closing === lowest.closing && day.date < lowest.date)
    ) {
      lowest = { date: day.date, closing: day.closing };
    }
    if (day.closing < 0 && (firstNegative === null || day.date < firstNegative)) {
      firstNegative = day.date;
    }
  }

  const lastForecastDay = days.at(-1);
  const beyondHorizon =
    lastForecastDay === undefined ? period.end >= today : period.end > lastForecastDay.date;

  return {
    income,
    expense,
    net: income - expense,
    closing,
    lowest,
    firstNegative,
    beyondHorizon,
  };
}
