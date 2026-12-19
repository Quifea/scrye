/**
 * Recurrence rules support a subset of RRULE, plus short-month and weekend adjustments.
 *
 * The `nominal` date follows the rule after short-month handling, before weekend adjustments.
 * It identifies the occurrence for exceptions and links to actual transactions via
 * `ruleId + nominal`. The `date` is the payment day after any weekend shift or manual move.
 */
import {
  addDays,
  addMonthsToYearMonth,
  daysInMonth,
  formatIsoDate,
  fromDayNumber,
  isValidIsoDate,
  parseIsoDate,
  toDayNumber,
  weekday,
  type IsoDate,
  type Weekday,
} from "./date";
import type { Kurus } from "./money";

export type Frequency = "once" | "weekly" | "monthly" | "yearly";

/** Day of the month (1–31) or the last day. */
export type MonthDay = number | "last";

/** Weekend handling: keep the date, move to Friday, or move to Monday. */
export type WeekendPolicy = "none" | "before" | "after";

/** Clamp to the last day or skip the month if the requested day does not exist. */
export type MissingDayPolicy = "clamp" | "skip";

export interface RecurrenceException {
  /** Nominal date of the occurrence this exception applies to. */
  date: IsoDate;
  /** Skip this occurrence. */
  skip?: boolean;
  /** Override the amount for this occurrence. */
  amount?: Kurus;
  /** Move this occurrence to another date and bypass the weekend adjustment. */
  moveTo?: IsoDate;
}

export interface RecurrenceRule {
  freq: Frequency;
  /** First eligible date and the only date for "once". Also supplies default days and weekdays. */
  start: IsoDate;
  /** Repeat every N weeks, months, or years. Defaults to 1. */
  interval?: number;
  /** Last eligible nominal date, inclusive. */
  end?: IsoDate;
  /** Maximum nominal occurrences, including skipped ones, like RRULE COUNT. */
  count?: number;
  /** Monthly days. Defaults to the day of `start`. */
  monthDays?: MonthDay[];
  /** Weekly days (1 = Monday). Defaults to the weekday of `start`. */
  weekdays?: Weekday[];
  /** Defaults to "clamp". */
  missingDay?: MissingDayPolicy;
  /** Defaults to "none". */
  weekend?: WeekendPolicy;
  exceptions?: RecurrenceException[];
}

export interface Occurrence {
  /** Zero-based nominal occurrence index, including skipped occurrences. */
  index: number;
  nominal: IsoDate;
  date: IsoDate;
  /** Amount override from an exception, if present. */
  amount?: Kurus;
  /** The weekend rule or a manual move changed the nominal date. */
  moved: boolean;
}

export class RecurrenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecurrenceError";
  }
}

const MAX_YEAR = 9999;
/** Weekend adjustments can move a date by up to two days. */
const MAX_WEEKEND_SHIFT = 2;

/** Validates the rule and returns any issues. */
export function validateRule(rule: RecurrenceRule): string[] {
  const errors: string[] = [];
  if (!["once", "weekly", "monthly", "yearly"].includes(rule.freq)) {
    errors.push(`Bilinmeyen tekrar türü: ${String(rule.freq)}`);
  }
  if (!isValidIsoDate(rule.start)) errors.push(`Geçersiz başlangıç tarihi: ${rule.start}`);
  if (rule.end !== undefined) {
    if (!isValidIsoDate(rule.end)) errors.push(`Geçersiz bitiş tarihi: ${rule.end}`);
    else if (isValidIsoDate(rule.start) && rule.end < rule.start) {
      errors.push(`Bitiş (${rule.end}) başlangıçtan (${rule.start}) önce olamaz`);
    }
  }
  if (rule.interval !== undefined && (!Number.isSafeInteger(rule.interval) || rule.interval < 1)) {
    errors.push(`Aralık pozitif tam sayı olmalı: ${String(rule.interval)}`);
  }
  if (rule.count !== undefined && (!Number.isSafeInteger(rule.count) || rule.count < 1)) {
    errors.push(`Tekrar sayısı pozitif tam sayı olmalı: ${String(rule.count)}`);
  }
  if (rule.monthDays !== undefined) {
    if (rule.freq !== "monthly") errors.push("Ay günleri yalnız aylık kuralda kullanılır");
    if (rule.monthDays.length === 0) errors.push("Ay günleri boş olamaz");
    for (const day of rule.monthDays) {
      if (day !== "last" && (!Number.isInteger(day) || day < 1 || day > 31)) {
        errors.push(`Geçersiz ay günü: ${String(day)}`);
      }
    }
  }
  if (rule.weekdays !== undefined) {
    if (rule.freq !== "weekly") errors.push("Hafta günleri yalnız haftalık kuralda kullanılır");
    if (rule.weekdays.length === 0) errors.push("Hafta günleri boş olamaz");
    for (const day of rule.weekdays) {
      if (!Number.isInteger(day) || day < 1 || day > 7) {
        errors.push(`Geçersiz hafta günü: ${String(day)}`);
      }
    }
  }
  if (rule.missingDay !== undefined && !["clamp", "skip"].includes(rule.missingDay)) {
    errors.push(`Geçersiz eksik gün davranışı: ${String(rule.missingDay)}`);
  }
  if (rule.weekend !== undefined && !["none", "before", "after"].includes(rule.weekend)) {
    errors.push(`Geçersiz hafta sonu davranışı: ${String(rule.weekend)}`);
  }
  const seen = new Set<string>();
  for (const exception of rule.exceptions ?? []) {
    if (!isValidIsoDate(exception.date)) {
      errors.push(`Geçersiz istisna tarihi: ${exception.date}`);
    } else if (seen.has(exception.date)) {
      errors.push(`Aynı tarihe iki istisna: ${exception.date}`);
    }
    seen.add(exception.date);
    if (exception.moveTo !== undefined && !isValidIsoDate(exception.moveTo)) {
      errors.push(`Geçersiz taşıma tarihi: ${exception.moveTo}`);
    }
    if (exception.amount !== undefined && !Number.isSafeInteger(exception.amount)) {
      errors.push(`İstisna tutarı tam sayı kuruş olmalı: ${String(exception.amount)}`);
    }
  }
  return errors;
}

function assertValid(rule: RecurrenceRule): void {
  const errors = validateRule(rule);
  if (errors.length > 0) throw new RecurrenceError(errors.join("; "));
}

/** Resolves a sorted, unique list of days for the given month. */
function resolveMonthDays(
  specs: readonly MonthDay[],
  year: number,
  month: number,
  missingDay: MissingDayPolicy,
): number[] {
  const last = daysInMonth(year, month);
  const days = new Set<number>();
  for (const spec of specs) {
    if (spec === "last") days.add(last);
    else if (spec <= last) days.add(spec);
    else if (missingDay === "clamp") days.add(last);
  }
  return [...days].sort((a, b) => a - b);
}

/**
 * Yields nominal dates in ascending order, honoring `end` and `count`.
 * Callers must bound iteration for rules with no end.
 */
export function* nominalDates(rule: RecurrenceRule): Generator<IsoDate> {
  assertValid(rule);
  const interval = rule.interval ?? 1;
  const missingDay = rule.missingDay ?? "clamp";
  const start = parseIsoDate(rule.start);
  let emitted = 0;

  // Return true to keep yielding or false to stop.
  const admit = (date: IsoDate): boolean => {
    if (rule.end !== undefined && date > rule.end) return false;
    if (rule.count !== undefined && emitted >= rule.count) return false;
    emitted++;
    return true;
  };

  switch (rule.freq) {
    case "once": {
      if (admit(rule.start)) yield rule.start;
      return;
    }
    case "weekly": {
      const days = [...new Set(rule.weekdays ?? [weekday(rule.start)])].sort((a, b) => a - b);
      const startNumber = toDayNumber(rule.start);
      const monday = startNumber - (weekday(rule.start) - 1);
      for (let week = 0; ; week += interval) {
        for (const day of days) {
          const dayNumber = monday + week * 7 + (day - 1);
          if (dayNumber < startNumber) continue;
          const date = fromDayNumber(dayNumber);
          if (Number(date.slice(0, 4)) > MAX_YEAR - 1) return;
          if (!admit(date)) return;
          yield date;
        }
      }
    }
    case "monthly": {
      const specs = rule.monthDays ?? [start.day];
      for (let step = 0; ; step += interval) {
        const { year, month } = addMonthsToYearMonth(start.year, start.month, step);
        if (year > MAX_YEAR - 1) return;
        for (const day of resolveMonthDays(specs, year, month, missingDay)) {
          const date = formatIsoDate({ year, month, day });
          if (date < rule.start) continue;
          if (!admit(date)) return;
          yield date;
        }
      }
    }
    case "yearly": {
      for (let step = 0; ; step += interval) {
        const year = start.year + step;
        if (year > MAX_YEAR - 1) return;
        const last = daysInMonth(year, start.month);
        if (start.day > last && missingDay === "skip") continue;
        const date = formatIsoDate({ year, month: start.month, day: Math.min(start.day, last) });
        if (!admit(date)) return;
        yield date;
      }
    }
  }
}

/** Shifts a weekend date to a weekday according to the rule. */
export function shiftForWeekend(date: IsoDate, policy: WeekendPolicy): IsoDate {
  if (policy === "none") return date;
  const day = weekday(date);
  if (day < 6) return date;
  if (policy === "before") return addDays(date, day === 6 ? -1 : -2);
  return addDays(date, day === 6 ? 2 : 1);
}

function exceptionMap(rule: RecurrenceRule): Map<IsoDate, RecurrenceException> {
  return new Map((rule.exceptions ?? []).map((exception) => [exception.date, exception]));
}

function toOccurrence(
  rule: RecurrenceRule,
  nominal: IsoDate,
  index: number,
  exceptions: Map<IsoDate, RecurrenceException>,
): Occurrence | null {
  const exception = exceptions.get(nominal);
  if (exception?.skip) return null;
  const date = exception?.moveTo ?? shiftForWeekend(nominal, rule.weekend ?? "none");
  const occurrence: Occurrence = { index, nominal, date, moved: date !== nominal };
  if (exception?.amount !== undefined) occurrence.amount = exception.amount;
  return occurrence;
}

function byDate(a: Occurrence, b: Occurrence): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.nominal < b.nominal ? -1 : a.nominal > b.nominal ? 1 : 0;
}

/**
 * Returns occurrences with actual dates in [from, to], sorted by date.
 * Weekend shifts and manual moves can bring nominal dates outside the range into it.
 */
export function expand(rule: RecurrenceRule, from: IsoDate, to: IsoDate): Occurrence[] {
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
    throw new RecurrenceError(`Geçersiz aralık: ${from} → ${to}`);
  }
  if (to < from) return [];
  const exceptions = exceptionMap(rule);
  let limit = addDays(to, MAX_WEEKEND_SHIFT);
  for (const exception of exceptions.values()) {
    if (exception.moveTo !== undefined && exception.moveTo >= from && exception.moveTo <= to) {
      if (exception.date > limit) limit = exception.date;
    }
  }

  const result: Occurrence[] = [];
  let index = 0;
  for (const nominal of nominalDates(rule)) {
    if (nominal > limit) break;
    const occurrence = toOccurrence(rule, nominal, index++, exceptions);
    if (occurrence && occurrence.date >= from && occurrence.date <= to) result.push(occurrence);
  }
  return result.sort(byDate);
}

/** Returns the first n occurrences on or after `from` for the date preview. */
export function nextOccurrences(rule: RecurrenceRule, from: IsoDate, n: number): Occurrence[] {
  if (!isValidIsoDate(from)) throw new RecurrenceError(`Geçersiz tarih: ${from}`);
  if (!Number.isSafeInteger(n) || n < 1) return [];
  const exceptions = exceptionMap(rule);
  // Scan through later nominal dates whose occurrences may have been moved earlier.
  let lastMoveNominal = "";
  for (const exception of exceptions.values()) {
    if (exception.moveTo !== undefined && exception.date > lastMoveNominal) {
      lastMoveNominal = exception.date;
    }
  }

  const found: Occurrence[] = [];
  let index = 0;
  for (const nominal of nominalDates(rule)) {
    if (found.length >= n) {
      const nth = [...found].sort(byDate)[n - 1];
      if (nth && nominal > addDays(nth.date, MAX_WEEKEND_SHIFT) && nominal > lastMoveNominal) {
        break;
      }
    }
    const occurrence = toOccurrence(rule, nominal, index++, exceptions);
    if (occurrence && occurrence.date >= from) found.push(occurrence);
  }
  return found.sort(byDate).slice(0, n);
}
