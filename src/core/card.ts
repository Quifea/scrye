/**
 * Assigns card purchases to statements and calculates payment due dates.
 *
 * A statement closes on the closing day, clamped to the end of the month. Purchases through
 * that date belong to that statement. Later purchases belong to the following month's statement.
 * Payment is due on the first clamped due day strictly after closing, then shifted for weekends
 * if needed (default: following Monday). The shift leaves statement membership unchanged.
 */
import {
  addMonthsToYearMonth,
  daysInMonth,
  formatIsoDate,
  isValidIsoDate,
  parseIsoDate,
  type IsoDate,
} from "./date";
import { splitInstallments, type Kurus } from "./money";
import { shiftForWeekend, type WeekendPolicy } from "./recurrence";

export interface CardCycle {
  /** Statement closing day (1–31). */
  statementDay: number;
  /** Payment due day (1–31). */
  dueDay: number;
  /** Weekend adjustment for due dates. Defaults to "after". */
  weekend?: WeekendPolicy;
}

export interface Statement {
  /** Statement closing date. */
  closing: IsoDate;
  /** Payment due date after any weekend adjustment. */
  due: IsoDate;
}

export interface CardCharge {
  id: string;
  name: string;
  date: IsoDate;
  /** Total in positive minor units. */
  amount: Kurus;
  /** Use income for a refund. Defaults to expense. */
  kind?: "expense" | "income";
  /** Installment count from 1 to 48. Defaults to 1. */
  installments?: number;
}

export interface CardInstallment {
  chargeId: string;
  name: string;
  /** One-based installment number. */
  index: number;
  count: number;
  /** Signed amount. Purchases add debt and refunds reduce it. */
  amount: Kurus;
  sourceDate: IsoDate;
  statement: Statement;
}

export interface StatementGroup {
  statement: Statement;
  /** Signed debt. */
  total: Kurus;
  lines: CardInstallment[];
}

export class CardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CardError";
  }
}

export const MAX_INSTALLMENTS = 48;

function isDayOfMonth(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 31;
}

/** Validates a card cycle and returns any issues. */
export function validateCycle(cycle: CardCycle): string[] {
  const errors: string[] = [];
  if (!isDayOfMonth(cycle.statementDay)) {
    errors.push(`Hesap kesim günü 1-31 arası tam sayı olmalı: ${String(cycle.statementDay)}`);
  }
  if (!isDayOfMonth(cycle.dueDay)) {
    errors.push(`Son ödeme günü 1-31 arası tam sayı olmalı: ${String(cycle.dueDay)}`);
  }
  if (cycle.weekend !== undefined && !["none", "before", "after"].includes(cycle.weekend)) {
    errors.push(`Geçersiz hafta sonu davranışı: ${String(cycle.weekend)}`);
  }
  return errors;
}

/** Validates a card transaction and returns any issues. */
export function validateCharge(charge: CardCharge): string[] {
  const errors: string[] = [];
  const label = charge.name || charge.id;
  if (!isValidIsoDate(charge.date)) errors.push(`${label}: geçersiz tarih: ${charge.date}`);
  if (!Number.isSafeInteger(charge.amount) || charge.amount < 0) {
    errors.push(`${label}: tutar pozitif tam sayı kuruş olmalı`);
  }
  if (charge.kind !== undefined && charge.kind !== "expense" && charge.kind !== "income") {
    errors.push(`${label}: geçersiz tür: ${String(charge.kind)}`);
  }
  const count = charge.installments;
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS)) {
    errors.push(
      `${label}: taksit sayısı 1-${MAX_INSTALLMENTS} arası tam sayı olmalı: ${String(count)}`,
    );
  }
  return errors;
}

function assertCycle(cycle: CardCycle): void {
  const errors = validateCycle(cycle);
  if (errors.length > 0) throw new CardError(errors.join("; "));
}

/** Returns the statement for the given year and month. */
function statementOfMonth(cycle: CardCycle, year: number, month: number): Statement {
  const closingDay = Math.min(cycle.statementDay, daysInMonth(year, month));
  const closing = formatIsoDate({ year, month, day: closingDay });
  const sameMonthDue = Math.min(cycle.dueDay, daysInMonth(year, month));
  let dueDate: IsoDate;
  if (sameMonthDue > closingDay) {
    dueDate = formatIsoDate({ year, month, day: sameMonthDue });
  } else {
    const next = addMonthsToYearMonth(year, month, 1);
    dueDate = formatIsoDate({
      ...next,
      day: Math.min(cycle.dueDay, daysInMonth(next.year, next.month)),
    });
  }
  return { closing, due: shiftForWeekend(dueDate, cycle.weekend ?? "after") };
}

/** Closing month for the purchase. */
function closingMonthOf(cycle: CardCycle, purchase: IsoDate): { year: number; month: number } {
  const { year, month, day } = parseIsoDate(purchase);
  const closingDay = Math.min(cycle.statementDay, daysInMonth(year, month));
  return day <= closingDay ? { year, month } : addMonthsToYearMonth(year, month, 1);
}

/** Statement containing the purchase. */
export function statementFor(cycle: CardCycle, purchase: IsoDate): Statement {
  return nthStatementAfter(cycle, purchase, 0);
}

/** Returns the statement n cycles after the purchase statement (0 calls statementFor). */
export function nthStatementAfter(cycle: CardCycle, purchase: IsoDate, n: number): Statement {
  assertCycle(cycle);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new CardError(`Ekstre sırası negatif olmayan tam sayı olmalı: ${String(n)}`);
  }
  const first = closingMonthOf(cycle, purchase);
  const target = addMonthsToYearMonth(first.year, first.month, n);
  return statementOfMonth(cycle, target.year, target.month);
}

/** The first installment goes on the purchase statement, then one per statement. */
export function chargeSchedule(cycle: CardCycle, charge: CardCharge): CardInstallment[] {
  assertCycle(cycle);
  const errors = validateCharge(charge);
  if (errors.length > 0) throw new CardError(errors.join("; "));
  const count = charge.installments ?? 1;
  const sign = charge.kind === "income" ? -1 : 1;
  return splitInstallments(charge.amount, count).map((part, i) => ({
    chargeId: charge.id,
    name: charge.name,
    index: i + 1,
    count,
    amount: part === 0 ? 0 : sign * part,
    sourceDate: charge.date,
    statement: nthStatementAfter(cycle, charge.date, i),
  }));
}

/** Groups transactions into statements sorted by due date. */
export function groupStatements(
  cycle: CardCycle,
  charges: readonly CardCharge[],
): StatementGroup[] {
  const groups = new Map<IsoDate, StatementGroup>();
  for (const charge of charges) {
    for (const line of chargeSchedule(cycle, charge)) {
      let group = groups.get(line.statement.closing);
      if (!group) {
        group = { statement: line.statement, total: 0, lines: [] };
        groups.set(line.statement.closing, group);
      }
      group.total += line.amount;
      group.lines.push(line);
    }
  }
  return [...groups.values()].sort((a, b) =>
    a.statement.due < b.statement.due ? -1 : a.statement.due > b.statement.due ? 1 : 0,
  );
}

/** Total signed installment debt due on or after `from`, to add back to today's balance. */
export function debtDueFrom(
  cycle: CardCycle,
  charges: readonly CardCharge[],
  from: IsoDate,
): Kurus {
  if (!isValidIsoDate(from)) throw new CardError(`Geçersiz tarih: ${from}`);
  let total = 0;
  for (const charge of charges) {
    for (const line of chargeSchedule(cycle, charge)) {
      if (line.statement.due >= from) total += line.amount;
    }
  }
  return total;
}
