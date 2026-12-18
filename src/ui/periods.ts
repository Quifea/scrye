/**
 * Dönem takvimi ve dönem özeti: aylık (gün D'den sonraki dönemin başlangıcından bir gün öncesine, iki uç dahil),
 * iki haftalık (14 günlük çakışmasız bloklar) ve özel tarih aralıkları.
 *
 * Saf modüldür: React, DOM ya da JS Date bilmez; tüm tarih işlemleri `@/core` üstündendir.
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

/** Ek dönem takvimi tanımı; `scrye.yaml` `takvimler:` ile aynı biçim. */
export type { RangeSpec };

/** İki ucu dahil tarih aralığı. */
export interface Period {
  start: IsoDate;
  end: IsoDate;
}

/** Bugünden önceki gerçekleşmiş akış (tutar pozitif kuruş). */
export interface PastFlow {
  date: IsoDate;
  kind: "income" | "expense";
  amount: Kurus;
}

/** Bir dönemin gelir/gider/net toplamı ve tahmin göstergeleri. */
export interface PeriodSummary {
  income: Kurus;
  /** Mutlak değer (pozitif ya da 0); tahmin günlerindeki değişken harcama payını da içerir. */
  expense: Kurus;
  /** income - expense */
  net: Kurus;
  /** Dönem son gününün kapanış bakiyesi; bitiş bugünden önce ya da tahmin ufkunun dışındaysa null. */
  closing: Kurus | null;
  /** [max(start, today), end] içindeki tahmin günlerinden en düşük kapanış; yoksa null. */
  lowest: { date: IsoDate; closing: Kurus } | null;
  /** Dönem içinde kapanışı 0'ın altına inen ilk tahmin günü; yoksa null. */
  firstNegative: IsoDate | null;
  /** Dönemin bir bölümü son tahmin gününden sonraya taşıyorsa true. */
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

/** Verilen tarihi kapsayan dönemi döndürür. Aylıkta başlangıcı `<= date` olan en son dönem seçilir. */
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

/** Dönemi belirtilen adım sayısı kadar ileri veya geri kaydırır (`steps` negatif ya da 0 olabilir). */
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

/** Dönemdeki gün sayısı (başlangıç ve bitiş dahil). */
export function periodLength(period: Period): number {
  assertValidPeriod(period);
  return diffDays(period.start, period.end) + 1;
}

/** Dönemdeki her günü başlangıçtan bitişe (ikisi de dahil) sırayla üretir. */
export function periodDays(period: Period): IsoDate[] {
  const length = periodLength(period);
  const result: IsoDate[] = [];
  for (let offset = 0; offset < length; offset++) {
    result.push(addDays(period.start, offset));
  }
  return result;
}

/**
 * Bir dönemi bugünden önceki gerçekleşmiş akışlar (`past`) ve bugünden sonraki tahmin günleri
 * (`days`) ile özetler.
 */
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
